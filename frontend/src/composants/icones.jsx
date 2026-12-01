const base = {
  width: 22,
  height: 22,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

const faire = (chemins) =>
  function Icone({ taille = 22, ...reste }) {
    return (
      <svg {...base} width={taille} height={taille} {...reste}>
        {chemins}
      </svg>
    );
  };

export const IcRetour = faire(<path d="M15 5l-7 7 7 7" />);
export const IcSuivant = faire(<path d="M9 5l7 7-7 7" />);
export const IcCloche = faire(<><path d="M6 17V11a6 6 0 0112 0v6l2 2H4z" /><path d="M10 21h4" /></>);
export const IcMaison = faire(<path d="M4 11l8-7 8 7v9a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1z" />);
export const IcEclair = faire(<path d="M13 3L5 14h6l-1 7 8-11h-6z" />);
export const IcFacture = faire(<><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>);
export const IcProfil = faire(<><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0116 0" /></>);
export const IcAppareil = faire(<><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>);
export const IcGroupe = faire(<><circle cx="9" cy="8" r="4" /><path d="M2 21a7 7 0 0114 0M17 4a4 4 0 010 8M22 21a7 7 0 00-4-6" /></>);
export const IcAide = faire(<><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1-1.5 2M12 17h.01" /></>);
export const IcCoche = faire(<path d="M5 12l5 5 9-10" />);
export const IcTelecharger = faire(<path d="M12 4v11M7 11l5 5 5-5M5 20h14" />);
export const IcGoutte = faire(<path d="M12 3s6 6.5 6 11a6 6 0 11-12 0c0-4.5 6-11 6-11z" />);
export const IcImage = faire(<><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-8 9" /></>);
export const IcMessage = faire(<path d="M4 5h16v11H9l-5 4z" />);
export const IcDocument = faire(<><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M9 8h6M9 12h6" /></>);
export const IcGauche = faire(<path d="M15 5l-7 7 7 7" />);
export const IcDroite = faire(<path d="M9 5l7 7-7 7" />);
