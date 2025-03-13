import xml.etree.ElementTree as ET

def update_hpl_file_password(xml_content, encryptedPassword):
    root = ET.fromstring(xml_content)
    for transform in root.findall('transform'):
        passwordElement = transform.find("httpPassword")
        if passwordElement is not None:  
            passwordElement.text = encryptedPassword
    updated_content = ET.tostring(root, encoding="unicode")  
    return updated_content
