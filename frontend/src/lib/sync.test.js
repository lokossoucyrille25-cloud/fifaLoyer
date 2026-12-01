import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ecrireSession } from './api.js';
import * as db from './db.js';
import { enfiler, entrees, nombreEnAttente, synchroniser } from './sync.js';

const json = (corps, statut = 200) => Response.json(corps, { status: statut });
const photo = () => new Blob(['jpeg'], { type: 'image/jpeg' });
const saisie = (extra = {}) => ({ type: 'elec', mois: '2026-11-01', nouvelIndex: 4231.6, ancienIndex: 4218, photo: photo(), ...extra });

// on attend que l'envoi lancé par enfiler() soit terminé avant de regarder la file
const fini = () => synchroniser();

beforeEach(async () => {
  ecrireSession({ access: 'a', refresh: 'r', utilisateur: { id: 7, role: 'locataire' } });
  await db.vider('releves');
});

afterEach(() => {
  vi.unstubAllGlobals();
  ecrireSession(null);
});

describe('saisie sans réseau', () => {
  it('garde le relevé sur le téléphone tant que le réseau est coupé', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));

    const entree = await enfiler(saisie());
    await fini();

    expect(entree.statut).toBe('en_attente');
    expect(await nombreEnAttente()).toBe(1);
    const [gardee] = await entrees();
    expect(gardee.nouvel_index).toBe(4231.6);
    expect(gardee.photo.size).toBe(4);
  });

  it('envoie tout seul au retour du réseau, avec le même identifiant', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('hors ligne'); }));
    const entree = await enfiler(saisie());
    await fini();

    const fetchMock = vi.fn(async () => json({ id: 31, statut: 'en_attente' }, 201));
    vi.stubGlobal('fetch', fetchMock);
    await synchroniser();

    const formulaire = fetchMock.mock.calls[0][1].body;
    expect(fetchMock.mock.calls[0][0]).toBe('/api/releves/');
    expect(formulaire.get('client_uuid')).toBe(entree.client_uuid);
    expect(formulaire.get('nouvel_index')).toBe('4231.6');
    expect(formulaire.get('mois')).toBe('2026-11-01');
    expect(formulaire.get('photo').name).toBe('compteur.jpg');

    const [envoyee] = await entrees();
    expect(envoyee).toMatchObject({ statut: 'envoye', releve_id: 31, statut_serveur: 'en_attente' });
    expect(await nombreEnAttente()).toBe(0);
  });

  it("n'envoie pas deux fois un relevé déjà parti", async () => {
    const fetchMock = vi.fn(async () => json({ id: 5, statut: 'en_attente' }, 201));
    vi.stubGlobal('fetch', fetchMock);

    await enfiler(saisie());
    await fini();
    await synchroniser();
    await synchroniser();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("envoie d'abord le plus ancien", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('hors ligne'); }));
    await enfiler(saisie({ nouvelIndex: 100 }));
    await new Promise((r) => setTimeout(r, 5));
    await enfiler(saisie({ type: 'eau', nouvelIndex: 12 }));
    await fini();

    const ordre = [];
    vi.stubGlobal('fetch', vi.fn(async (_url, options) => {
      ordre.push(options.body.get('type'));
      return json({ id: ordre.length, statut: 'en_attente' }, 201);
    }));
    await synchroniser();

    expect(ordre).toEqual(['elec', 'eau']);
  });
});

describe('réponses du serveur', () => {
  it("marque un relevé refusé et garde le motif, sans le renvoyer", async () => {
    const fetchMock = vi.fn(async () => json({ nouvel_index: ['On ne peut pas saisir un relevé pour un mois à venir.'] }, 400));
    vi.stubGlobal('fetch', fetchMock);

    await enfiler(saisie());
    await fini();
    await synchroniser();

    const [rejetee] = await entrees();
    expect(rejetee.statut).toBe('rejete');
    expect(rejetee.erreur).toBe('On ne peut pas saisir un relevé pour un mois à venir.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('réessaie plus tard quand le serveur est en panne', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ detail: 'erreur' }, 503)));

    await enfiler(saisie());
    await fini();

    expect(await nombreEnAttente()).toBe(1);
  });

  it('ne touche pas aux relevés des autres comptes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('hors ligne'); }));
    await enfiler(saisie());
    await fini();

    ecrireSession({ access: 'b', refresh: 'r', utilisateur: { id: 8, role: 'locataire' } });
    expect(await entrees()).toEqual([]);
    expect(await nombreEnAttente()).toBe(0);
  });
});
