import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErreurApi, ErreurReseau, ecrireSession, get, inscription, lireCache, lireSession, post, recupererFichier } from './api.js';
import * as db from './db.js';

const SESSION = { access: 'ancien', refresh: 'r1', utilisateur: { id: 4, role: 'locataire' } };
const json = (corps, statut = 200) => Response.json(corps, { status: statut });

beforeEach(async () => {
  ecrireSession(SESSION);
  await db.vider('cache');
});

afterEach(() => {
  vi.unstubAllGlobals();
  ecrireSession(null);
});

describe('get', () => {
  it('envoie le jeton et garde la réponse pour le hors connexion', async () => {
    const fetchMock = vi.fn(async () => json({ nom: 'Mariam' }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await get('/moi/')).toEqual({ nom: 'Mariam' });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/moi/');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer ancien');
    expect((await lireCache('/moi/')).donnees).toEqual({ nom: 'Mariam' });
  });

  it('garde un cache séparé pour chaque compte', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ a: 1 })));
    await get('/moi/');

    ecrireSession({ ...SESSION, utilisateur: { id: 9, role: 'locataire' } });
    expect(await lireCache('/moi/')).toBeUndefined();
  });

  it('lève ErreurReseau quand le réseau est coupé', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(get('/moi/')).rejects.toBeInstanceOf(ErreurReseau);
  });

  it("remonte le message de l'API en cas d'erreur", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ detail: 'Pas de bail actif.' }, 404)));
    const erreur = await get('/bail/').catch((e) => e);
    expect(erreur).toBeInstanceOf(ErreurApi);
    expect(erreur.statut).toBe(404);
    expect(erreur.message).toBe('Pas de bail actif.');
  });
});

describe('jeton expiré', () => {
  it('rafraîchit le jeton puis rejoue la requête', async () => {
    const appels = [];
    vi.stubGlobal('fetch', vi.fn(async (url, options) => {
      appels.push([url, options.headers.Authorization]);
      if (url === '/api/auth/rafraichir/') return json({ access: 'neuf' });
      return appels.length === 1 ? json({ detail: 'expiré' }, 401) : json({ ok: true });
    }));

    expect(await post('/factures/3/payer/', { operateur: 'mtn' })).toEqual({ ok: true });
    expect(appels.map((a) => a[0])).toEqual(['/api/factures/3/payer/', '/api/auth/rafraichir/', '/api/factures/3/payer/']);
    expect(appels[2][1]).toBe('Bearer neuf');
  });

  it('déconnecte si le jeton de rafraîchissement est refusé', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ detail: 'non' }, 401)));
    await get('/moi/').catch(() => { });
    expect(lireSession()).toBeNull();
  });
});

describe('recupererFichier', () => {
  it("n'ajoute pas deux fois le préfixe /api aux liens donnés par le serveur", async () => {
    // régression : les photos du propriétaire restaient « indisponibles » (/api/api/...)
    const fetchMock = vi.fn(async () => new Response(new Blob(['image']), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const blob = await recupererFichier('/api/releves/12/photo/');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/releves/12/photo/');
    expect(blob.size).toBe(5);
  });

  it('accepte aussi un chemin sans préfixe', async () => {
    const fetchMock = vi.fn(async () => new Response(new Blob(['x']), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await recupererFichier('/paiements/5/quittance/');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/paiements/5/quittance/');
  });

  it("échoue clairement quand le fichier n'existe pas", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
    await expect(recupererFichier('/api/releves/1/photo/')).rejects.toThrow('Fichier indisponible (404)');
  });
});

describe('inscription', () => {
  it('envoie les infos au endpoint public et enregistre la session', async () => {
    const fetchMock = vi.fn(async () =>
      json({ access: 'acc', refresh: 'ref', utilisateur: { id: 10, role: 'proprietaire', nom_complet: 'Kossi' } }, 201),
    );
    vi.stubGlobal('fetch', fetchMock);

    const utilisateur = await inscription({
      nom_complet: 'Kossi',
      telephone: '0196001122',
      email: '',
      mot_de_passe: 'secret123',
    });

    expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/inscription/');
    expect(utilisateur.role).toBe('proprietaire');
    expect(lireSession()).toMatchObject({ access: 'acc', refresh: 'ref' });
  });
});
