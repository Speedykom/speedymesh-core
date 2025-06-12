import os
from django.core.management.base import BaseCommand
from django.db import IntegrityError
from pipeline.models import Pipeline
from utils.minio import client
from datetime import datetime
import json
import logging

class Command(BaseCommand):
    help = 'Migrate pipeline metadata from Minio to PostgreSQL'

    def add_arguments(self, parser):
        parser.add_argument(
            '--force',
            action='store_true',
            help='Skip confirmation prompt and force migration',
        )

    def handle(self, *args, **options):
        # Prevent execution in production
        if os.environ.get('ENVIRONMENT') == 'production':
            self.stdout.write(self.style.ERROR(
                '\nERROR: This migration script cannot be run in production environment.\n'
                'This is a one-time migration tool intended for development and staging environments only.\n'
                'Please run this in your development environment first, verify the data, then deploy.'
            ))
            return
        
        self.stdout.write('\n' + '='*50)
        self.stdout.write('Pipeline Metadata Migration Tool')
        self.stdout.write('='*50)
        self.stdout.write('\nThis script is part of an initiative to move the pipeline data to a relational database instead of MinIO metadata.')
        self.stdout.write('\nATTENTION: This will delete existing pipeline metadata in the database.')
        
        # Ask for confirmation unless force flag is used
        if not options['force']:
            try:
                confirm = input('\nDo you want to proceed? [y/N]: ')
                if confirm.lower() != 'y':
                    self.stdout.write('\nMigration cancelled.')
                    return
            except (EOFError, KeyboardInterrupt):
                self.stdout.write('\nMigration cancelled.')
                return

        self.stdout.write('\nStarting metadata migration...')
        
        try:
            # List all objects in pipelines bucket with prefix pipelines-created
            objects = client.list_objects('pipelines', prefix='pipelines-created/', recursive=True)
            
            # Create a set to track processed pipeline identifiers
            processed_pipelines = set()
            
            # Clear existing pipeline metadata
            Pipeline.objects.all().delete()
            self.stdout.write('Cleared existing pipeline metadata from database.')
            
            migrated_count = 0
            error_count = 0
            skipped_count = 0
            duplicate_count = 0
            
            for obj in objects:
                try:
                    # Only process .hpl files
                    if not obj.object_name.endswith('.hpl'):
                        skipped_count += 1
                        continue
                        
                    # Extract user_id and name from path
                    # Format: pipelines-created/user_id/name/name.hpl
                    parts = obj.object_name.split('/')
                    if len(parts) < 4:
                        skipped_count += 1
                        continue
                        
                    user_id = parts[1]
                    name = parts[2]
                    
                    # Create a unique identifier for this pipeline
                    pipeline_identifier = f"{user_id}:{name}"
                    
                    # Skip if we've already processed this pipeline
                    if pipeline_identifier in processed_pipelines:
                        duplicate_count += 1
                        continue
                        
                    processed_pipelines.add(pipeline_identifier)
                    
                    # Check if pipeline already exists in database
                    if Pipeline.objects.filter(owner_id=user_id, name=name).exists():
                        self.stdout.write(self.style.WARNING(
                            f'Pipeline {name} already exists in database for user {user_id}, skipping...'
                        ))
                        skipped_count += 1
                        continue

                    # Try to get metadata JSON
                    try:
                        metadata_path = f"pipelines-created/{user_id}/{name}/{name}.json"
                        metadata_obj = client.get_object('pipelines', metadata_path)
                        metadata = json.loads(metadata_obj.read().decode('utf-8'))
                        metadata_obj.close()
                        metadata_obj.release_conn()
                    except Exception as e:
                        self.stdout.write(self.style.WARNING(
                            f'No metadata found for {name}, skipping file'
                        ))
                        skipped_count += 1
                        continue

                    # Create new Pipeline record
                    pipeline = Pipeline.objects.create(
                        owner_id=user_id,
                        name=name,
                        minio_path=obj.object_name,
                        created=datetime.fromisoformat(metadata['created']) if 'created' in metadata else obj.last_modified,
                        check_status=metadata.get('check_status', ''),
                        check_text=metadata.get('check_text', ''),
                        description=metadata.get('description', '')
                    )
                    
                    # Delete metadata file from MinIO after successful migration
                    try:
                        metadata_path = f"pipelines-created/{user_id}/{name}/{name}.json"   
                        client.remove_object('pipelines', metadata_path)
                        self.stdout.write(self.style.SUCCESS(
                            f'Successfully deleted metadata from MinIO: {metadata_path}'
))
                    except Exception as e:
                        self.stdout.write(self.style.WARNING(
                            f'Could not delete metadata from MinIO: {metadata_path}. Error: {str(e)}'
                        ))
                    
                    migrated_count += 1
                    self.stdout.write(self.style.SUCCESS(
                        f'Successfully migrated pipeline: {name} for user: {user_id}' ))
                    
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
