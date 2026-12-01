import textwrap
from io import BytesIO

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

from comptes import telephone as tel

from ..models import Facture, PartChargeCommune
from . import formats

VERT = HexColor("#0E5A49")
ENCRE = HexColor("#17211D")
GRIS = HexColor("#55625D")
LIGNE = HexColor("#E3DED2")


def entete(pdf, titre, sous_titre):
    largeur, hauteur = A4
    pdf.setFillColor(VERT)
    pdf.rect(0, hauteur - 40 * mm, largeur, 40 * mm, stroke=0, fill=1)
    pdf.setFillColor(HexColor("#FFFFFF"))
    pdf.setFont("Helvetica-Bold", 22)
    pdf.drawString(20 * mm, hauteur - 20 * mm, titre)
    pdf.setFont("Helvetica", 11)
    pdf.drawString(20 * mm, hauteur - 29 * mm, sous_titre)
    return largeur, hauteur


def ligne_info(pdf, y, libelle, valeur):
    pdf.setFillColor(GRIS)
    pdf.setFont("Helvetica", 10)
    pdf.drawString(20 * mm, y, libelle)
    pdf.setFillColor(ENCRE)
    pdf.setFont("Helvetica-Bold", 11)
    pdf.drawString(70 * mm, y, str(valeur))
    return y - 7 * mm


def generer_facture(facture):
    bail = facture.bail
    logement = bail.logement
    tampon = BytesIO()
    pdf = canvas.Canvas(tampon, pagesize=A4)
    pdf.setTitle(f"Facture {facture.numero}")
    largeur, hauteur = entete(pdf, "Facture de loyer", f"N° {facture.numero}")

    y = hauteur - 56 * mm
    statut_libelles = {
        Facture.PAYEE: "Payée",
        Facture.EN_VERIFICATION: "En vérification",
        Facture.EN_RETARD: "En retard",
        Facture.A_PAYER: "À payer",
    }
    statut_affiche = facture.statut_affiche()
    for libelle, valeur in [
        ("Propriétaire", logement.proprietaire.nom_complet),
        ("Locataire", bail.locataire.nom_complet),
        ("Logement", f"{logement.nom}, {logement.ville}".strip(", ")),
        ("Période", formats.mois_annee(facture.mois).capitalize()),
        ("Échéance", formats.jour_mois_annee(facture.date_echeance)),
        ("Statut", statut_libelles.get(statut_affiche, facture.get_statut_display())),
    ]:
        y = ligne_info(pdf, y, libelle, valeur)

    y -= 4 * mm
    pdf.setStrokeColor(LIGNE)
    pdf.line(20 * mm, y + 3 * mm, largeur - 20 * mm, y + 3 * mm)
    y -= 5 * mm

    lib_elec = (
        f"Électricité ({formats.nombre(facture.conso_elec)} kWh)"
        if facture.conso_elec
        else "Électricité"
    )
    lib_eau = (
        f"Eau ({formats.nombre(facture.conso_eau)} m³)"
        if facture.conso_eau
        else "Eau"
    )
    lignes = [
        ("Loyer", facture.loyer),
        (lib_elec, facture.electricite),
        (lib_eau, facture.eau),
        ("Autres charges", facture.autres),
    ]
    if facture.charges_communes:
        lignes.append(("Charges communes", facture.charges_communes))

    pen = facture.penalite_actuelle()
    if pen:
        lignes.append(("Pénalité de retard", pen))

    pdf.setFont("Helvetica", 11)
    for libelle, montant in lignes:
        pdf.setFillColor(ENCRE)
        pdf.drawString(20 * mm, y, libelle)
        pdf.drawRightString(largeur - 20 * mm, y, f"{formats.fcfa(montant)} FCFA")
        y -= 7 * mm

    if facture.charges_communes:
        parts = PartChargeCommune.objects.filter(
            bail=bail, charge__mois=facture.mois
        ).select_related("charge")
        if parts.exists():
            pdf.setFont("Helvetica", 9)
            pdf.setFillColor(GRIS)
            for part in parts:
                pdf.drawString(24 * mm, y, f"• {part.charge.libelle}")
                pdf.drawRightString(largeur - 20 * mm, y, f"{formats.fcfa(part.montant)} FCFA")
                y -= 5 * mm
            y -= 2 * mm

    pdf.setStrokeColor(LIGNE)
    pdf.line(20 * mm, y + 3 * mm, largeur - 20 * mm, y + 3 * mm)
    y -= 6 * mm
    pdf.setFont("Helvetica-Bold", 14)
    pdf.setFillColor(VERT)
    lib_total = "Total payé" if facture.statut == Facture.PAYEE else "Total à payer"
    pdf.drawString(20 * mm, y, lib_total)
    pdf.drawRightString(largeur - 20 * mm, y, f"{formats.fcfa(facture.total())} FCFA")

    pdf.setFont("Helvetica-Oblique", 9)
    pdf.setFillColor(GRIS)
    pdf.drawString(
        20 * mm,
        20 * mm,
        "Facture mensuelle générée par l'application fifaLoyer — règlement via Mobile Money ou auprès du propriétaire.",
    )
    pdf.showPage()
    pdf.save()
    return tampon.getvalue()


def generer_contrat(bail):
    logement = bail.logement
    tampon = BytesIO()
    pdf = canvas.Canvas(tampon, pagesize=A4)
    pdf.setTitle(f"Contrat de bail - {logement.code}")
    largeur, hauteur = entete(
        pdf,
        "Contrat de bail d'habitation",
        f"{logement.nom} ({logement.code})",
    )

    y = hauteur - 54 * mm

    def titre_section(texte):
        nonlocal y
        pdf.setFillColor(VERT)
        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(20 * mm, y, texte)
        y -= 2 * mm
        pdf.setStrokeColor(LIGNE)
        pdf.line(20 * mm, y, largeur - 20 * mm, y)
        y -= 6 * mm

    titre_section("1. Parties au contrat")
    y = ligne_info(pdf, y, "Bailleur (Propriétaire)", logement.proprietaire.nom_complet)
    if logement.proprietaire.email:
        y = ligne_info(pdf, y, "Email bailleur", logement.proprietaire.email)
    y = ligne_info(pdf, y, "Preneur (Locataire)", bail.locataire.nom_complet)
    y = ligne_info(pdf, y, "Téléphone locataire", tel.afficher(bail.locataire.telephone))
    if bail.locataire.email:
        y = ligne_info(pdf, y, "Email locataire", bail.locataire.email)

    y -= 4 * mm
    titre_section("2. Désignation du logement")
    y = ligne_info(pdf, y, "Logement", f"{logement.nom} (réf. {logement.code})")
    if logement.ville:
        y = ligne_info(pdf, y, "Localisation", logement.ville)
    y = ligne_info(pdf, y, "Index initial électricité", f"{formats.nombre(logement.index_initial_elec)} kWh")
    y = ligne_info(pdf, y, "Index initial eau", f"{formats.nombre(logement.index_initial_eau)} m³")

    y -= 4 * mm
    titre_section("3. Conditions financières")
    y = ligne_info(pdf, y, "Loyer mensuel", f"{formats.fcfa(bail.loyer)} FCFA")
    y = ligne_info(pdf, y, "Dépôt de garantie (Caution)", f"{formats.fcfa(bail.caution)} FCFA")
    y = ligne_info(pdf, y, "Tarif électricité", f"{formats.fcfa(bail.prix_kwh)} FCFA / kWh")
    y = ligne_info(pdf, y, "Tarif eau", f"{formats.fcfa(bail.prix_m3)} FCFA / m³")
    y = ligne_info(pdf, y, "Autres charges fixes", f"{formats.fcfa(bail.autres_charges)} FCFA / mois")

    y -= 4 * mm
    titre_section("4. Échéances, retards et durée")
    y = ligne_info(pdf, y, "Jour d'échéance", f"Le {bail.jour_echeance} de chaque mois")
    y = ligne_info(pdf, y, "Délai de grâce", f"{bail.delai_grace} jour(s)")
    plafond_txt = (
        f" (plafond {formats.fcfa(bail.plafond_penalite)} FCFA)"
        if bail.plafond_penalite is not None
        else " (sans plafond)"
    )
    y = ligne_info(
        pdf,
        y,
        "Pénalité de retard",
        f"{formats.fcfa(bail.penalite_par_jour)} FCFA / jour{plafond_txt}",
    )
    y = ligne_info(pdf, y, "Date d'entrée", formats.jour_mois_annee(bail.date_debut))
    if bail.date_fin:
        y = ligne_info(pdf, y, "Date de fin", formats.jour_mois_annee(bail.date_fin))
    else:
        y = ligne_info(pdf, y, "Statut du bail", "Actif (durée indéterminée)" if bail.actif else "Clôturé")

    if not bail.actif or bail.caution_retenue > 0:
        y -= 4 * mm
        titre_section("5. Décompte de restitution de caution")
        y = ligne_info(pdf, y, "Caution versée", f"{formats.fcfa(bail.caution)} FCFA")
        y = ligne_info(pdf, y, "Retenue appliquée", f"{formats.fcfa(bail.caution_retenue)} FCFA")
        if bail.complement_caution_du:
            y = ligne_info(
                pdf, y, "Complément dû par locataire", f"{formats.fcfa(bail.complement_caution_du)} FCFA"
            )
        else:
            y = ligne_info(
                pdf, y, "Net à restituer au locataire", f"{formats.fcfa(bail.caution_a_restituer)} FCFA"
            )
        if bail.motif_retenue:
            pdf.setFillColor(GRIS)
            pdf.setFont("Helvetica", 9)
            for ligne in textwrap.wrap(f"Motif : {bail.motif_retenue}", width=85)[:3]:
                pdf.drawString(20 * mm, y, ligne)
                y -= 5 * mm

    y_sig = max(38 * mm, y - 10 * mm)
    pdf.setStrokeColor(LIGNE)
    pdf.line(20 * mm, y_sig, 85 * mm, y_sig)
    pdf.line(120 * mm, y_sig, largeur - 20 * mm, y_sig)
    pdf.setFillColor(GRIS)
    pdf.setFont("Helvetica", 9)
    pdf.drawString(20 * mm, y_sig - 5 * mm, "Signature du bailleur")
    pdf.drawString(120 * mm, y_sig - 5 * mm, "Signature du locataire")

    pdf.setFont("Helvetica-Oblique", 8.5)
    pdf.drawString(
        20 * mm,
        15 * mm,
        "Document établi via l'application fifaLoyer à titre contractuel entre le bailleur et le preneur.",
    )
    pdf.showPage()
    pdf.save()
    return tampon.getvalue()
