var permission = $evaluation.getPermission();
var resource = permission.getResource();
var context = $evaluation.getContext();
var identity = context.getIdentity();

var currentUserId = identity != null ? identity.getId() : null;
var attrs = resource != null ? resource.getAttributes() : null;

if (currentUserId != null && attrs != null) {
  var granted = false;

  // 1. Direct user grant
  var userConsumers = attrs.get("user_consumers");
  if (userConsumers != null) {
    for (var i = 0; i < userConsumers.size(); i++) {
      var value = userConsumers.get(i);
      if (value != null && String(value) == String(currentUserId)) {
        $evaluation.grant();
        granted = true;
        break;
      }
    }
  }

  // 2. Team grant — only check if not already granted
  if (!granted) {
    var teamConsumers = attrs.get("team_consumers");
    if (teamConsumers != null) {
      var userGroups = identity.getAttributes().getValue("groups");
      if (userGroups != null) {
        for (var j = 0; j < teamConsumers.size(); j++) {
          var teamId = String(teamConsumers.get(j));
          for (var k = 0; k < userGroups.size(); k++) {
            if (String(userGroups.asString(k)) == teamId) {
              $evaluation.grant();
              break;
            }
          }
        }
      }
    }
  }
}
