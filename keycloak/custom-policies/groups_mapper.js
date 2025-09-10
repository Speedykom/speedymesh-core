print('--------------------- executing groups_mapper.js')


print("user: ",user)
print("user.id: ",user.id)
print("user.email: ",user.email)
print("user.groups: ",user.groups)

try {
    print("user object: ", JSON.stringify(user, null, 2))
} catch (e) {
    print("Error stringifying user object: ", e)
}


var mapped_groups = []
try {
    var groups = user.getGroupsStream()
    print("user groups: ", groups)
    groups.forEach(function(group) {
        print("****user group: ", group)
        print("group.id: ", group.getId())
        print("group.name: ", group.getName())
        /*
        mapped_groups.push({
            id: group.getId(),
            name: group.getName(),
        })*/
       mapped_groups.push(group.getId())
    })
    
} catch (e) {
    print("Error accessing user groups: ", e)
}


exports =  "hiiiii"
print("typeof exports: ", typeof exports)
print("mapped_groups: ", mapped_groups)
print("typeof mapped_groups: ", typeof mapped_groups)
print("typeof mapped_groups[0]: ", typeof mapped_groups[0])


print('----------------- finished executing groups_mapper.js')
