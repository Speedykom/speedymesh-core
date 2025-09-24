var permission = $evaluation.getPermission();
var resource = permission.getResource();
var context = $evaluation.getContext();
var identity = context.getIdentity();
dp_creator = resource.getAttributes().creator[0];


if (dp_creator == identity.getId()) {
  $evaluation.grant();
}
