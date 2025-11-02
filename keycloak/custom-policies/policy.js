print("=== Debug: My Policy3 ===");

// Context
var context = $evaluation.getContext();
print("Context class: " + context.getClass());

// Identity
var identity = context.getIdentity();
try { print("User ID: " + identity.getId()); } catch (e) { print("Error printing user ID: " + e); }
try { print("User Attributes: " + JSON.stringify(identity.getAttributes())); } catch (e) { print("Error printing user attributes: " + e); }

var contextAttributes = context.getAttributes();
print( " ------------------------------------ Context attributes --------------------------------------")
print(contextAttributes)

// Resource

try { 
    var permission = $evaluation.getPermission();
    var resource = permission.getResource();


} catch (e) { print("Error getting resourse" + e); }
if (resource != null) {
    try { print("Resource Name: " + resource.getName()); } catch (e) { print("Error printing resource name: " + e); }
    try { print("Resource ID: " + resource.getId()); } catch (e) { print("Error printing resource ID: " + e); }
    try { print("Resource Type: " + resource.getType()); } catch (e) { print("Error printing resource type: " + e); }
    try { print("Resource Scopes: " + resource.getScopes().toArray()); } catch (e) { print("Error printing resource scopes: " + e); }
    try { print("Resource attributes: " + resource.getAttributes()); } catch (e) { print("Error printing resource attributes: " + e); }

} else {
    print("No resource in context");
}

// Permission (what we are evaluating)
var permission = $evaluation.getPermission();
print("Permission Requested: " + permission);

