import os
os.environ["SCHEDULER_ENABLED"] = "false"

from app import create_app
from app.extensions import db
from app.models import TermOffering
from app.services import legacy_mapping

app = create_app()
with app.app_context():
    unmapped = legacy_mapping.unmapped_occurrences(None, None)
    if not unmapped:
        print("All occurrences are already mapped! No fix needed.")
    else:
        offering = TermOffering.query.first()
        if not offering:
            print("ERROR: No TermOffering found. Run seed_timetable_demo.py first.")
        else:
            count = 0
            for occ in unmapped:
                legacy_mapping.map_occurrence(
                    occ.id,
                    offering.id,
                    "admin@gcu.edu.pk",
                    "Mapped demo occurrence for attendance reports",
                )
                count += 1
            db.session.commit()
            print(f"SUCCESS: Mapped {count} unmapped occurrence(s) to offering #{offering.id}!")
