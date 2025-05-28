from django.core.management.base import BaseCommand
from pipeline.models import Pipeline
from utils.minio import client
from datetime import datetime
import json
import logging

class Command(BaseCommand):
    help = 'Migrate pipeline metadata from Minio to PostgreSQL'

    def handle(self, *args, **options):
        self.stdout.write('Starting metadata migration...')
        
        try:
            # List all objects in pipelines bucket with prefix pipelines-created
            objects = client.list_objects('pipelines', prefix='pipelines-created/', recursive=True)
            
            migrated_count = 0
            error_count = 0
            
            for obj in objects:
                try:
                    # Only process .hpl files
                    if not obj.object_name.endswith('.hpl'):
                        continue
                        
                    # Extract user_id and name from path
                    # Format: pipelines-created/user_id/name/name.hpl
                    parts = obj.object_name.split('/')
                    if len(parts) < 4:
                        continue
                        
                    user_id = parts[1]
                    name = parts[2]
                    
                    # Try to get metadata JSON
                    try:
                        metadata_path = f"pipelines-created/{user_id}/{name}/{name}.json"
                        metadata_obj = client.get_object('pipelines', metadata_path)
                        metadata = json.loads(metadata_obj.read().decode('utf-8'))
                        metadata_obj.close()
                        metadata_obj.release_conn()
                    except Exception as e:
                        self.stdout.write(self.style.WARNING(
                            f'No metadata found for {name}, using defaults'
                        ))
                        metadata = {
                            'created': obj.last_modified.isoformat() if obj.last_modified else datetime.utcnow().isoformat(),
                            'check_status': 'unknown',
                            'check_text': '',
                            'description': ''
                        }
                    
                    # Create or update Pipeline record
                    pipeline, created = Pipeline.objects.update_or_create(
                        user_id=user_id,
                        name=name,
                        defaults={
                            'minio_path': obj.object_name,
                            'created': datetime.fromisoformat(metadata.get('created', obj.last_modified.isoformat())),
                            'check_status': metadata.get('check_status', 'unknown'),
                            'check_text': metadata.get('check_text', ''),
                            'description': metadata.get('description', '')
                        }
                    )
                    
                    migrated_count += 1
                    self.stdout.write(self.style.SUCCESS(
                        f'Successfully migrated pipeline: {name} for user: {user_id}'
                    ))
                    
                except Exception as e:
                    error_count += 1
                    self.stdout.write(self.style.ERROR(
                        f'Error migrating pipeline {obj.object_name}: {str(e)}'
                    ))
            
            self.stdout.write(self.style.SUCCESS(
                f'Migration completed. Successfully migrated: {migrated_count}, Errors: {error_count}'
            ))
            
        except Exception as e:
            self.stdout.write(self.style.ERROR(f'Migration failed: {str(e)}'))
