

var permission = $evaluation.getPermission();
var resource = permission.getResource();
print('---s------------------ executing dp_is_private_policy.js')
dp_access = resource.getAttributes().access_type[0]
print(dp_access)

if (dp_access == "private") {
  print("Data Product is private")
  $evaluation.grant();
} else {
    print("Data Product is not private")
}

print('----------------- finished executing dp_is_private_policy.js')
