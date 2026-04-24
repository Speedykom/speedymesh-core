var permission = $evaluation.getPermission();
var resource = permission.getResource();
var context = $evaluation.getContext();
var identity = context.getIdentity();

var currentUserId = identity != null ? identity.getId() : null;
var attrs = resource != null ? resource.getAttributes() : null;
var consumers = attrs != null ? attrs.get("user_consumers") : null;

if (currentUserId != null && consumers != null) {
  for (var i = 0; i < consumers.size(); i++) {
    var value = consumers.get(i);
    if (value != null && String(value) == String(currentUserId)) {
      $evaluation.grant();
      break;
    }
  }
}
