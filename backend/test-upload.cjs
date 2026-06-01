const fs = require('fs');
const FormData = require('form-data');
const axios = require('axios');

async function testUpload() {
  try {
    const formData = new FormData();
    const filePath = './images/henry longsword.png';
    formData.append('image', fs.createReadStream(filePath));

    const response = await axios.post('http://localhost:5000/api/upload-image', formData, {
      headers: formData.getHeaders()
    });

    console.log(response.data.imageUri);
  } catch (error) {
    console.error('Error:', error.response ? error.response.data : error.message);
  }
}

testUpload();
