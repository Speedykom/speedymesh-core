from django.core.management.base import BaseCommand
from dataproduct.models import DataProduct
import uuid
from datetime import date
import logging

logger = logging.getLogger(__name__)

class Command(BaseCommand):
    help = 'Add dummy data to the DataProduct model'

    def handle(self, *args, **kwargs):
        # Check if there is already data in the DataProduct table
        existing_products = DataProduct.objects.all()
        
        if existing_products.exists():
            logger.warning(f'DataProduct table already has data ({existing_products.count()} records). Skipping dummy data creation.')
            return  # Exit early if data exists

        # If no data exists, proceed with creating the dummy data
        logger.info('No data found in DataProduct table. Proceeding with dummy data creation.')
        
        # Base MinIO URL
        minio_base_url = "https://minio.example.com/bucket_name/audit_trails/"

        # Data Product 1
        data_product_1 = DataProduct.objects.create(
            id=uuid.uuid4(),
            name="Healthcare Analytics",
            description="Data product containing analytics data for healthcare sector.",
            owner_id=uuid.uuid4(),
            creation_date=date.today(),
            last_update=date.today(),
            data={
                "patient_data": {
                    "patient_id": "P12345",
                    "age": 45,
                    "conditions": ["diabetes", "hypertension"]
                },
                "hospital_data": {
                    "hospital_id": "H6789",
                    "beds": 150,
                    "location": "New York"
                }
            },
            quality_metrics={
                "accuracy": 99.8,
                "completeness": 98.5,
                "timeliness": 97.0
            },
            metadata={
                "source": "hospital_records",
                "type": "analytics"
            },
            usage_guidelines="Use for healthcare analytics and reporting.",
            input_ports=[
                {
                    "source": "Operational System A",
                    "data_contract": {
                        "schema": "schema_v1",
                        "expected_format": "CSV",
                        "ingestion_method": "file drop",
                        "location": "/data/incoming/system_a/"
                    }
                }
            ],
            #output_ports=[
            #    {
            #        "type": "SQL view",
            #        "access_method": "API endpoint",
            #        "format": "JSON",
            #        "location": "https://api.example.com/v1/disease/outbreaks"
            #    }
            #],
            discovery_port={
                "metadata": {
                    "description": "Analytics data for the healthcare sector.",
                    "tags": ["healthcare", "analytics", "public health"],
                    "schema": {
                        "fields": [
                            {"name": "patient_id", "type": "string"},
                            {"name": "age", "type": "integer"},
                            {"name": "conditions", "type": "array"}
                        ]
                    }
                },
                "documentation": "https://docs.example.com/healthcare_analytics",
                "accessibility": "Open to healthcare providers"
            },
            consumers="healthcare_providers",
            data_pipeline="ETL_pipeline_1",
            audit_trail=f"{minio_base_url}healthcare_analytics_audit.json",
            organization="Tunisia",
            team="Ministers of Health",
            domain="Human Health",
            team_id=uuid.uuid4(),
            access_type = "public"
        )

        # Data Product 2
        data_product_2 = DataProduct.objects.create(
            id=uuid.uuid4(),
            name="Animal Health Monitoring",
            description="Data product containing health monitoring data for animals.",
            owner_id=uuid.uuid4(),
            creation_date=date.today(),
            last_update=date.today(),
            data={
                "animal_data": {
                    "animal_id": "A123",
                    "species": "cow",
                    "age": 5,
                    "vaccinations": ["foot and mouth disease", "rabies"]
                },
                "farm_data": {
                    "farm_id": "F456",
                    "location": "Texas",
                    "number_of_animals": 200
                }
            },
            quality_metrics={
                "accuracy": 99.0,
                "completeness": 97.5,
                "timeliness": 96.0
            },
            metadata={
                "source": "farm_records",
                "type": "monitoring"
            },
            usage_guidelines="Use for monitoring animal health and vaccinations.",
            input_ports=[
                {
                    "source": "Operational System B",
                    "data_contract": {
                        "schema": "schema_v2",
                        "expected_format": "JSON",
                        "ingestion_method": "API",
                        "location": "https://api.example.com/v1/animal_health/input"
                    }
                }
            ],
            #output_ports=[
            #    {
            #        "type": "SQL view",
            #        "access_method": "API endpoint",
            #        "format": "JSON",
            #        "location": "https://api.example.com/v1/disease/outbreaks"
            #    }
            #],
            discovery_port={
                "metadata": {
                    "description": "Health monitoring data for animals.",
                    "tags": ["animal health", "monitoring", "veterinary"],
                    "schema": {
                        "fields": [
                            {"name": "animal_id", "type": "string"},
                            {"name": "species", "type": "string"},
                            {"name": "vaccinations", "type": "array"}
                        ]
                    }
                },
                "documentation": "https://docs.example.com/animal_health_monitoring",
                "accessibility": "Open to veterinarians"
            },
            consumers="veterinarians",
            data_pipeline="ETL_pipeline_2",
            audit_trail=f"{minio_base_url}animal_health_monitoring_audit.json",
            organization="African Union",
            team="Veterinary Institutes",
            domain="Animal Health",
            team_id=uuid.uuid4(),
            access_type = "public"
        )

        # Data Product 3
        data_product_3 = DataProduct.objects.create(
            id=uuid.uuid4(),
            name="Disease Outbreak Data",
            description="Data product containing data on disease outbreaks.",
            owner_id=uuid.uuid4(),
            creation_date=date.today(),
            last_update=date.today(),
            data={
                "outbreak_data": [
                    {"disease": "COVID-19", "cases": 12000, "deaths": 500, "recovered": 11500},
                    {"disease": "Ebola", "cases": 500, "deaths": 300, "recovered": 150}
                ],
                "location_data": [
                    {"location_id": "L101", "region": "North America", "country": "USA"},
                    {"location_id": "L102", "region": "Africa", "country": "DRC"}
                ]
            },
            quality_metrics={
                "accuracy": 98.5,
                "completeness": 97.0,
                "timeliness": 95.0
            },
            metadata={
                "source": "health_department",
                "type": "outbreak"
            },
            usage_guidelines="Use for tracking and managing disease outbreaks.",
            input_ports=[
                {
                    "source": "Operational System C",
                    "data_contract": {
                        "schema": "schema_v3",
                        "expected_format": "JSON",
                        "ingestion_method": "API",
                        "location": "https://api.example.com/v1/disease/input"
                    }
                }
            ],
            #output_ports=[
            #    {
            #        "type": "SQL view",
            #        "access_method": "API endpoint",
            #        "format": "JSON",
            #        "location": "https://api.example.com/v1/disease/outbreaks"
            #    }
            #],
            discovery_port={
                "metadata": {
                    "description": "Data on disease outbreaks.",
                    "tags": ["disease", "outbreak", "epidemiology"],
                    "schema": {
                        "fields": [
                            {"name": "disease", "type": "string"},
                            {"name": "cases", "type": "integer"},
                            {"name": "deaths", "type": "integer"},
                            {"name": "recovered", "type": "integer"}
                        ]
                    }
                },
                "documentation": "https://docs.example.com/disease_outbreak_data",
                "accessibility": "Open to epidemiologists"
            },
            consumers="epidemiologists",
            data_pipeline="ETL_pipeline_3",
            audit_trail=f"{minio_base_url}disease_outbreak_data_audit.json",
            organization="World Health Organization",
            team="Global Health Security Team",
            domain="Human Health",
            team_id=uuid.uuid4(),
            access_type = "private",
        )

        # Log success message
        logger.info('Successfully added dummy health-related data products.')
