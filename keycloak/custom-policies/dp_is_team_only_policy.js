

var permission = $evaluation.getPermission();
var resource = permission.getResource();
print("IIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIII")
print('--------------------- executing dp_is_team_only_policy.js')
dp_access = resource.getAttributes().access_type[0]
print(dp_access)

if (dp_access == "teamonly") {
  print("Data Product is team only")
  $evaluation.grant();
} else {
    print("Data Product is not team only")
  }
print('----------------- finished executing dp_is_team_only_policy.js')
