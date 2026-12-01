from io import BytesIO

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

from . import formats
from .pdf import ENCRE, GRIS, LIGNE, VERT, entete, ligne_info


def generer(paiement):
    facture = paiement.facture
    bail = facture.bail
    tampon = BytesIO()
    pdf = canvas.Canvas(tampon, pagesize=A4)
    pdf.setTitle(f"Quittance {facture.numero}")
    largeur, hauteur = entete(pdf, "Quittance de loyer", f"N° {facture.numero}")

    y = hauteur - 58 * mm
    date_paiement = paiement.valide_le or paiement.cree_le
    for libelle, valeur in [
        ("Propriétaire", bail.logement.proprietaire.nom_complet),
        ("Locataire", bail.locataire.nom_complet),
        ("Logement", f"{bail.logement.nom}, {bail.logement.ville}".strip(", ")),
        ("Période", formats.mois_annee(facture.mois).capitalize()),
        ("Payée le", formats.jour_mois_annee(date_paiement.date())),
    ]:
        y = ligne_info(pdf, y, libelle, valeur)

    y -= 6 * mm
    pdf.setStrokeColor(LIGNE)
    pdf.line(20 * mm, y + 3 * mm, largeur - 20 * mm, y + 3 * mm)
    y -= 4 * mm

    lignes = [
        ("Loyer", facture.loyer),
        ("Électricité", facture.electricite),
        ("Eau", facture.eau),
        ("Autres charges", facture.autres),
    ]
    if facture.charges_communes:
        lignes.append(("Charges communes", facture.charges_communes))
    if facture.penalite:
        lignes.append(("Pénalité de retard", facture.penalite))
    pdf.setFont("Helvetica", 11)
    for libelle, montant in lignes:
        pdf.setFillColor(ENCRE)
        pdf.drawString(20 * mm, y, libelle)
        pdf.drawRightString(largeur - 20 * mm, y, f"{formats.fcfa(montant)} FCFA")
        y -= 7 * mm

    pdf.line(20 * mm, y + 3 * mm, largeur - 20 * mm, y + 3 * mm)
    y -= 6 * mm
    pdf.setFont("Helvetica-Bold", 14)
    pdf.setFillColor(VERT)
    pdf.drawString(20 * mm, y, "Total payé")
    pdf.drawRightString(largeur - 20 * mm, y, f"{formats.fcfa(paiement.montant)} FCFA")

    y -= 14 * mm
    pdf.setFont("Helvetica", 10)
    pdf.setFillColor(GRIS)
    pdf.drawString(
        20 * mm, y, f"Payé avec {paiement.get_operateur_display()} · réf. {paiement.reference}"
    )
    pdf.setFont("Helvetica-Oblique", 9)
    pdf.drawString(
        20 * mm,
        20 * mm,
        "Document généré par l'application après confirmation du paiement par le propriétaire.",
    )
    pdf.showPage()
    pdf.save()
    return tampon.getvalue()
