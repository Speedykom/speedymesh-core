"""
Django Management Command for Policy Team Migration

Usage:
    python manage.py migrate_policy_team
"""

from django.core.management.base import BaseCommand
from utils.policy_team_manager import auto_assign_existing_admins


class Command(BaseCommand):
    help = 'Migrate all existing super admins and organization admins to the policy team'

    def handle(self, *args, **options):
        self.stdout.write(
            self.style.SUCCESS('Starting policy team migration...')
        )
        
        try:
            results = auto_assign_existing_admins()
            
            self.stdout.write(
                self.style.SUCCESS(
                    f"Migration completed successfully!\n"
                    f"Super admins assigned: {results['super_admins_assigned']}\n"
                    f"Org admins assigned: {results['org_admins_assigned']}\n"
                    f"Total assigned: {results['super_admins_assigned'] + results['org_admins_assigned']}\n"
                    f"Errors: {len(results['errors'])}"
                )
            )
            
            if results['errors']:
                self.stdout.write(
                    self.style.WARNING("Errors encountered:")
                )
                for error in results['errors']:
                    self.stdout.write(
                        self.style.ERROR(f"  - {error}")
                    )
                    
        except Exception as e:
            self.stdout.write(
                self.style.ERROR(f'Migration failed: {str(e)}')
            )
