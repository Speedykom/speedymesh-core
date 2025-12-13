var context = $evaluation.getContext();
var identity = context.getIdentity();
var permission = $evaluation.getPermission();
var resource = permission.getResource();

var resource_team_id = resource.getAttributes().team_id ? resource.getAttributes().team_id[0] : null;
var user_attributes = identity.getAttributes();
var user_groups_attr = user_attributes.getValue('groups');
if (user_groups_attr && user_groups_attr.size() > 0) {
    var user_team_id = user_groups_attr.asString(0);
    if (resource_team_id == user_team_id) {
        $evaluation.grant();
    }
} else {
    print("User has no 'groups' attribute");
}
