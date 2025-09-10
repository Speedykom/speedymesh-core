var permission = $evaluation.getPermission();
var resource = permission.getResource();
var context = $evaluation.getContext();
var identity = context.getIdentity();
print('--------------------- executing is_dp_creator_policy.js')
dp_creator = resource.getAttributes().creator[0];
print('dp_creator:', dp_creator)
print('current_user:', identity.getId())



if (dp_creator == identity.getId()) {
  print("User is the creator of the Data Product")
  $evaluation.grant();
} else {
    print("User is not the creator of the Data Product")
}

print('----------------- finished executing is_dp_creator_policy.js')
