from django.db import models
import uuid

# Create your models here.
class AccessRequest(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    requester = models.UUIDField(default=uuid.uuid4, editable=False) ## The id of the user who requested the access
    resource = models.UUIDField(editable=False) ## The resource id 
    resource_team = models.UUIDField(editable=False) ## The id of the team who made the resource
    resource_type = models.CharField(max_length=20) # The access type 
    creation_date = models.DateField(auto_now_add=True)
    status = models.CharField(max_length=20) ## pending - approved - denied
    


