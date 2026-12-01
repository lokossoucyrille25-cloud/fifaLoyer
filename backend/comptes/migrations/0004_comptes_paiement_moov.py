from django.db import migrations


def remplir_moov(apps, schema_editor):
    User = apps.get_model("comptes", "User")
    for user in User.objects.filter(role="proprietaire"):
        comptes = dict(user.comptes_paiement or {})
        if not comptes.get("moov"):
            comptes["moov"] = "0164921604"
            user.comptes_paiement = comptes
            user.save(update_fields=["comptes_paiement"])


class Migration(migrations.Migration):

    dependencies = [
        ("comptes", "0003_user_comptes_paiement"),
    ]

    operations = [
        migrations.RunPython(remplir_moov, migrations.RunPython.noop),
    ]
