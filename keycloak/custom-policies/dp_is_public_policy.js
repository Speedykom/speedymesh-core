

var permission = $evaluation.getPermission();
var resource = permission.getResource();
print("IIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIII")
print('--------------------- executing dp_is_public_policy.js')
dp_access = resource.getAttributes().access_type[0]
print(dp_access)

if (dp_access == "public") {
  print("Data Product is public")
  $evaluation.grant();
} else {
    print("Data Product is not public")
}

print('----------------- finished executing dp_is_public_policy.js')
