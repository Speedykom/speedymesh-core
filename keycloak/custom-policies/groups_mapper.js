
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
