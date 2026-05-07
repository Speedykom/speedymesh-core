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
    var userSize = userConsumers.size();
    for (var i = 0; i < userSize; i++) {
      if (String(userConsumers.get(i)) == String(currentUserId)) {
        $evaluation.grant();
        granted = true;
        break;
      }
    }
  }

  // 2. Team grant — only check if not already granted
  if (!granted) {
    var teamConsumers = attrs.get("team_consumers");
    if (teamConsumers != null && teamConsumers.size() > 0) {
      var userGroups = identity.getAttributes().getValue("groups");
      if (userGroups != null && userGroups.size() > 0) {
        var userGroupSet = {};
        var groupsSize = userGroups.size();
        for (var k = 0; k < groupsSize; k++) {
          userGroupSet[String(userGroups.asString(k))] = true;
        }
        var teamSize = teamConsumers.size();
        for (var j = 0; j < teamSize; j++) {
          if (userGroupSet[String(teamConsumers.get(j))]) {
            $evaluation.grant();
            break;
          }
        }
      }
    }
  }
}
