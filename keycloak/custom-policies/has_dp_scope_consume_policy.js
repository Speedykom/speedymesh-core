var permission = $evaluation.getPermission();
var resource = permission.getResource();
var context = $evaluation.getContext();
var identity = context.getIdentity();

print('--------------------- executing has_dp_scope_consume_policy.js')

var consumed_data_products = identity.getAttributes().getValue('consumed_data_products');

print('consumed_data_products:', consumed_data_products)
print('resource_id:', resource.getId())

if (consumed_data_products) {
    for (var i = 0; i < consumed_data_products.size(); i++) {
        print('consumed_data_product[' + i + ']:', consumed_data_products.asString(i));
        if (consumed_data_products.asString(i) == resource.getId()) {
            print('Match found for resource ID:', resource.getId());
            $evaluation.grant();
            break;
        }
    }
}


print('----------------- finished executing has_dp_scope_consume_policy.js')
