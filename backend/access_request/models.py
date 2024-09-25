from django.db import models
import uuid

# Create your models here.
class AccessRequest(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    requester = models.UUIDField(default=uuid.uuid4, editable=False)
    resource = models.UUIDField(editable=False)
    concerned_team = models.UUIDField(editable=False)
    type = models.CharField(max_length=20) 
    creation_date = models.DateField(auto_now_add=True)
    status = models.CharField(max_length=20)
    


