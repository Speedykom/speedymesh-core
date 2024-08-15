from django.core.management.base import BaseCommand
from dataproduct.models import DataProduct, QualityMetrics
import uuid
from datetime import date

class Command(BaseCommand):
    help = 'Add dummy data to the DataProduct model'

    def handle(self, *args, **kwargs):
        # Data Product 1
        quality_metrics_1 = QualityMetrics.objects.create(
            id=uuid.uuid4(),
            product_id=uuid.uuid4(),
            accuracy=99.8,
            completeness=98.5,
            timeliness=97.0
        )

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
            quality_metrics=quality_metrics_1,
            metadata={
                "source": "hospital_records",
                "type": "analytics"
            },
            usage_guidelines="Use for healthcare analytics and reporting.",
            output_ports="api/v1/healthcare/analytics",
            input_ports="api/v1/healthcare/input",
            consumers="healthcare_providers",
            data_pipeline="ETL_pipeline_1"
        )

        # Data Product 2
        quality_metrics_2 = QualityMetrics.objects.create(
            id=uuid.uuid4(),
            product_id=uuid.uuid4(),
            accuracy=99.0,
            completeness=97.5,
            timeliness=96.0
        )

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
            quality_metrics=quality_metrics_2,
            metadata={
                "source": "farm_records",
                "type": "monitoring"
            },
            usage_guidelines="Use for monitoring animal health and vaccinations.",
            output_ports="api/v1/animal_health/monitoring",
            input_ports="api/v1/animal_health/input",
            consumers="veterinarians",
            data_pipeline="ETL_pipeline_2"
        )

        # Data Product 3
        quality_metrics_3 = QualityMetrics.objects.create(
            id=uuid.uuid4(),
            product_id=uuid.uuid4(),
            accuracy=98.5,
            completeness=97.0,
            timeliness=95.0
        )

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
            quality_metrics=quality_metrics_3,
            metadata={
                "source": "health_department",
                "type": "outbreak"
            },
            usage_guidelines="Use for tracking and managing disease outbreaks.",
            output_ports="api/v1/disease/outbreaks",
            input_ports="api/v1/disease/input",
            consumers="epidemiologists",
            data_pipeline="ETL_pipeline_3"
        )

        self.stdout.write(self.style.SUCCESS(f'Successfully added dummy health-related data products.'))
