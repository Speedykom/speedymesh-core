var permission = $evaluation.getPermission();
var resource = permission.getResource();
var context = $evaluation.getContext();
var identity = context.getIdentity();

var consumed_data_products = identity.getAttributes().getValue('consumed_data_products');

if (consumed_data_products) {
    for (var i = 0; i < consumed_data_products.size(); i++) {
        if (consumed_data_products.asString(i) == resource.getId()) {
            $evaluation.grant();
            break;
        }
    }
}   
