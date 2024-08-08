from django.core.management.base import BaseCommand
from datacontract.models import DataContract, QualityAttributes, ServiceLevelObjectives
from dataproduct.models import DataProduct
import uuid
from datetime import date

class Command(BaseCommand):
    help = 'Add dummy data to the DataContract model'

    def handle(self, *args, **kwargs):
        # Fetch DataProduct instances to associate with DataContract instances
        healthcare_analytics = DataProduct.objects.get(name="Healthcare Analytics")
        animal_health_monitoring = DataProduct.objects.get(name="Animal Health Monitoring")
        disease_outbreak_data = DataProduct.objects.get(name="Disease Outbreak Data")

        # Data Contract 1
        quality_attributes_1 = QualityAttributes.objects.create(
            id=uuid.uuid4(),
            contract_id=uuid.uuid4(),
            attribute="accuracy",
            criteria=">= 99.8"
        )

        service_level_objectives_1 = ServiceLevelObjectives.objects.create(
            id=uuid.uuid4(),
            contract_id=uuid.uuid4(),
            availability="99.9%",
            retention="7 years",
            latency="1 hour",
            freshness="1 day",
            frequency="daily",
            backup="daily"
        )

        data_contract_1 = DataContract.objects.create(
            id=uuid.uuid4(),
            name="Healthcare Analytics Contract",
            description="Contract for accessing healthcare analytics data.",
            owner_id=uuid.uuid4(),
            data_product=healthcare_analytics,
            terms_conditions="Use for healthcare analytics and reporting.",
            billing_details="Free for public healthcare institutions.",
            creation_date=date.today(),
            last_update=date.today(),
            data={
                "contract_details": {
                    "provider": "Healthcare Analytics Provider",
                    "consumer": "Public Health Department"
                }
            }
        )
        data_contract_1.quality_attributes.add(quality_attributes_1)
        data_contract_1.service_level_objectives.add(service_level_objectives_1)

        # Data Contract 2
        quality_attributes_2 = QualityAttributes.objects.create(
            id=uuid.uuid4(),
            contract_id=uuid.uuid4(),
            attribute="completeness",
            criteria=">= 97.5"
        )

        service_level_objectives_2 = ServiceLevelObjectives.objects.create(
            id=uuid.uuid4(),
            contract_id=uuid.uuid4(),
            availability="99.7%",
            retention="5 years",
            latency="2 hours",
            freshness="12 hours",
            frequency="twice daily",
            backup="weekly"
        )

        data_contract_2 = DataContract.objects.create(
            id=uuid.uuid4(),
            name="Animal Health Monitoring Contract",
            description="Contract for accessing animal health monitoring data.",
            owner_id=uuid.uuid4(),
            data_product=animal_health_monitoring,
            terms_conditions="Use for monitoring animal health and vaccinations.",
            billing_details="Subscription based, monthly fee.",
            creation_date=date.today(),
            last_update=date.today(),
            data={
                "contract_details": {
                    "provider": "Animal Health Monitoring Provider",
                    "consumer": "Veterinary Clinics"
                }
            }
        )
        data_contract_2.quality_attributes.add(quality_attributes_2)
        data_contract_2.service_level_objectives.add(service_level_objectives_2)

        # Data Contract 3
        quality_attributes_3 = QualityAttributes.objects.create(
            id=uuid.uuid4(),
            contract_id=uuid.uuid4(),
            attribute="timeliness",
            criteria=">= 95.0"
        )

        service_level_objectives_3 = ServiceLevelObjectives.objects.create(
            id=uuid.uuid4(),
            contract_id=uuid.uuid4(),
            availability="99.5%",
            retention="10 years",
            latency="4 hours",
            freshness="24 hours",
            frequency="daily",
            backup="monthly"
        )

        data_contract_3 = DataContract.objects.create(
            id=uuid.uuid4(),
            name="Disease Outbreak Data Contract",
            description="Contract for accessing disease outbreak data.",
            owner_id=uuid.uuid4(),
            data_product=disease_outbreak_data,
            terms_conditions="Use for tracking and managing disease outbreaks.",
            billing_details="Free for public health organizations.",
            creation_date=date.today(),
            last_update=date.today(),
            data={
                "contract_details": {
                    "provider": "Disease Outbreak Data Provider",
                    "consumer": "Epidemiologists"
                }
            }
        )
        data_contract_3.quality_attributes.add(quality_attributes_3)
        data_contract_3.service_level_objectives.add(service_level_objectives_3)

        self.stdout.write(self.style.SUCCESS(f'Successfully added dummy health-related data contracts.'))
