var context = $evaluation.getContext();
var identity = context.getIdentity();
var permission = $evaluation.getPermission();
var resource = permission.getResource();



var resource_team_id = resource.getAttributes().team_id[0];
var user_attributes = identity.getAttributes();


print('--------------------- executing is_dp_team_member_policy.js')
print('resource_team_id:', resource_team_id)
print('user_attributes:', user_attributes.toMap())
print('context_attributes:', context.getAttributes().toMap())


var user_groups_attr= user_attributes.getValue('groups')

var user_team_id = user_groups_attr.asString(0)
  

if (resource_team_id == user_team_id) {
  print("User is a member of the Data Product's team")
  $evaluation.grant();
} else {
  print("User is not a member of the Data Product's team")
}

print('----------------- finished executing is_dp_team_member_policy.js')
