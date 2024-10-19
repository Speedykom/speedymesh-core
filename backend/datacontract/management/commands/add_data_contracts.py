from django.core.management.base import BaseCommand
from datacontract.models import DataContract
from dataproduct.models import DataProduct
import uuid
from datetime import date
import logging

logger = logging.getLogger(__name__)

class Command(BaseCommand):
    help = 'Add dummy data to the DataContract model'

    def handle(self, *args, **kwargs):
        # Check if there is already data in the DataContract table
        if DataContract.objects.exists():
            logger.warning('DataContract table already has data. Skipping dummy data creation.')
            return  # Exit early if data exists

        # If no data is present, continue with creating the dummy data
        try:
            # Fetch DataProduct instances to associate with DataContract instances
            healthcare_analytics = DataProduct.objects.get(name="Healthcare Analytics")
            animal_health_monitoring = DataProduct.objects.get(name="Animal Health Monitoring")
            disease_outbreak_data = DataProduct.objects.get(name="Disease Outbreak Data")
        except DataProduct.DoesNotExist:
            logger.error('One or more DataProduct instances not found. Make sure the required data products exist.')
            return

        # Data Contract 1
        data_contract_1 = DataContract.objects.create(
            id=uuid.uuid4(),
            name="Healthcare Analytics Contract",
            team="Health",
            description="Contract for accessing healthcare analytics data.",
            owner_id="bba1d05d-6fde-408c-ae25-1b865d801047",
            owner_name="HealthTech Solutions",  
            data_product=healthcare_analytics,
            terms_conditions="Use for healthcare analytics and reporting.",
            creation_date=date.today(),
            last_update=date.today(),
            quality_attributes={
                "accuracy": ">= 99.8"
            },
            schema=[
                {"columnName": "patient_id", "dataType": "STRING", "constraints": "PRIMARY KEY"},
                {"columnName": "treatment_code", "dataType": "INTEGER", "constraints": ""},
                {"columnName": "diagnosis_code", "dataType": "INTEGER", "constraints": ""},
                {"columnName": "billing_code", "dataType": "INTEGER", "constraints": ""},
                {"columnName": "date_of_service", "dataType": "TIMESTAMP", "constraints": ""}
            ],
            version="1.0.0",
            service_level_objectives={
                "availability": "99.9%",
                "retention": "7 years",
                "latency": "1 hour",
                "freshness": "1 day",
                "frequency": "daily",
                "backup": "daily"
            },
            consumers=["MoH", "MediHealth Solutions"]
        )

        # Data Contract 2
        data_contract_2 = DataContract.objects.create(
            id=uuid.uuid4(),
            name="Animal Health Monitoring Contract",
            team="Media",
            description="Contract for accessing animal health monitoring data.",
            owner_id=uuid.uuid4(),
            owner_name="AnimalCare org",  
            data_product=animal_health_monitoring,
            terms_conditions="Use for monitoring animal health and vaccinations.",
            creation_date=date.today(),
            last_update=date.today(),
            quality_attributes={
                "completeness": ">= 97.5"
            },
            schema=[
                {"columnName": "animal_id", "dataType": "STRING", "constraints": "PRIMARY KEY"},
                {"columnName": "health_status", "dataType": "STRING", "constraints": ""},
                {"columnName": "last_checkup_date", "dataType": "TIMESTAMP", "constraints": ""},
                {"columnName": "vaccination_records", "dataType": "STRING", "constraints": ""}
            ],
            version="1.0.0",
            service_level_objectives={
                "availability": "99.7%",
                "retention": "5 years",
                "latency": "2 hours",
                "freshness": "12 hours",
                "frequency": "twice daily",
                "backup": "weekly"
            },
            consumers=["VetCare", "AgroHealth Partners"]
        )

        # Data Contract 3
        data_contract_3 = DataContract.objects.create(
            id=uuid.uuid4(),
            name="Disease Outbreak Data Contract",
            team="Health",
            description="Contract for accessing disease outbreak data.",
            owner_id=uuid.uuid4(),
            owner_name="Global Disease Control",  
            data_product=disease_outbreak_data,
            terms_conditions="Use for tracking and managing disease outbreaks.",
            creation_date=date.today(),
            last_update=date.today(),
            quality_attributes={
                "timeliness": ">= 95.0"
            },
            schema=[
                {"columnName": "outbreak_id", "dataType": "STRING", "constraints": "PRIMARY KEY"},
                {"columnName": "disease_name", "dataType": "STRING", "constraints": ""},
                {"columnName": "reported_cases", "dataType": "INTEGER", "constraints": ""},
                {"columnName": "location", "dataType": "STRING", "constraints": ""},
                {"columnName": "report_date", "dataType": "TIMESTAMP", "constraints": ""}
            ],
            version="1.0.0",
            service_level_objectives={
                "availability": "99.5%",
                "retention": "10 years",
                "latency": "4 hours",
                "freshness": "24 hours",
                "frequency": "daily",
                "backup": "monthly"
            },
            consumers=["Global Health Organization", "Epidemiology Labs"]
        )

        # Log success message
        logger.info('Successfully added dummy health-related data contracts.')
