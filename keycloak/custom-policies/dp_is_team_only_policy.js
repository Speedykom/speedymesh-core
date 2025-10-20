

var permission = $evaluation.getPermission();
var resource = permission.getResource();
dp_access = resource.getAttributes().access_type[0]

if (dp_access == "teamonly") {
  $evaluation.grant();
} 
