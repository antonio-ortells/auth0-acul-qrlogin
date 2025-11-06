const express = require('express');
const jwt = require('jsonwebtoken');
const bodyParser = require('body-parser');
const QRCode = require('qrcode'); // For generating the QR code

const app = express();
const PORT = 3000; // Running on the original port 3000

// --- CONFIGURATION ---
const JWT_ISSUER_DOMAIN = 'https://self-jwt-signer.com'; // MANDATORY ISSUER CLAIM
// ---------------------

app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());

// --- Helper Functions and HTML Generation ---

/**
 * Generates the complete HTML content for the page.
 */
function generateHtml(claims = [{ key: 'user_id', value: '12345' }], secret = '', token = null, qrCodeDataUrl = null, error = null) {
    
    // Function to generate table rows from the claims array
    const generateTableRows = (claimsList) => {
        return claimsList.map(claim => `
            <tr>
                <td><input type="text" name="claims_key[]" value="${claim.key || ''}" required></td>
                <td><input type="text" name="claims_value[]" value="${claim.value || ''}"></td>
                <td><button type="button" class="remove-row" onclick="removeRow(this)">Remove</button></td>
            </tr>
        `).join('');
    };

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>JWT Signer Tool (Project Alef)</title>
    <style>
        body { font-family: sans-serif; padding: 20px; max-width: 800px; margin: auto; }
        h1 { color: #333; }
        form { background: #f9f9f9; padding: 20px; border-radius: 8px; }
        label { display: block; margin-bottom: 5px; font-weight: bold; }
        input[type="text"], textarea { width: 100%; padding: 8px; margin-bottom: 10px; border: 1px solid #ddd; border-radius: 4px; box-sizing: border-box; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
        th, td { padding: 8px; border: 1px solid #ddd; text-align: left; }
        th { background-color: #eee; }
        .token-output { background: #e8e8ff; border: 1px solid #ccc; padding: 15px; border-radius: 4px; overflow-wrap: break-word; margin-bottom: 20px; }
        .qr-code-box { text-align: center; margin-top: 20px; } 
        .error { color: red; font-weight: bold; margin-bottom: 15px; }
        .add-row { background-color: #5cb85c; color: white; border: none; padding: 8px 12px; border-radius: 4px; cursor: pointer; margin-bottom: 15px; }
        .remove-row { background-color: #d9534f; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; }
        .secret-input { margin-bottom: 15px; }
        .submit-button { background-color: #007bff; color: white; border: none; padding: 10px 15px; border-radius: 4px; cursor: pointer; font-size: 16px; }
    </style>
</head>
<body>

    <h1>🔐 JWT Signer Tool (Project Alef)</h1>
    ${error ? `<p class="error">Error: ${error}</p>` : ''}

    <form action="/sign-jwt" method="POST">
        
        <h2>1. JWT Claims (Payload)</h2>
        <p>Enter the key/value pairs for your JWT payload. **Mandatory claims <code>exp</code> (one year) and <code>iss</code> (${JWT_ISSUER_DOMAIN}) will be added automatically.**</p>
        
        <table id="claimsTable">
            <thead>
                <tr>
                    <th style="width: 35%;">Key (Claim Name)</th>
                    <th style="width: 55%;">Value (Claim Value)</th>
                    <th style="width: 10%;">Action</th>
                </tr>
            </thead>
            <tbody>
                ${generateTableRows(claims)}
            </tbody>
        </table>
        <button type="button" class="add-row" onclick="addRow()">+ Add Claim</button>

        <hr>

        <h2>2. Symmetric Key (Secret)</h2>
        <div class="secret-input">
            <label for="secret">Enter Symmetric Key (Used for HS256 Signing):</label>
            <input type="text" id="secret" name="secret" value="${secret}" required>
        </div>

        <button type="submit" class="submit-button">Sign JWT</button>
    </form>

    ${token ? `
        <hr>
        <h2>3. Generated JWT Token & QR Code</h2>
        
        <div class="token-output">
            <strong>Token String:</strong>
            <p id="jwtToken">${token}</p>
            <button onclick="copyToClipboard('jwtToken')">Copy to Clipboard</button>
        </div>

        ${qrCodeDataUrl ? `
            <div class="qr-code-box">
                <strong>QR Code:</strong>
                <img src="${qrCodeDataUrl}" alt="QR Code for JWT" style="width: 350px; height: 350px; display: block; margin: 5px auto 0 auto;">
            </div>
        ` : ''}
    ` : ''}

    <script>
        // CLIENT-SIDE JAVASCRIPT FUNCTIONS FOR DYNAMIC TABLE
        function addRow(key = '', value = '') {
            const tableBody = document.getElementById('claimsTable').getElementsByTagName('tbody')[0];
            const newRow = tableBody.insertRow();
            
            newRow.innerHTML = \`
                <td><input type="text" name="claims_key[]" value="\${key}" required></td>
                <td><input type="text" name="claims_value[]" value="\${value}"></td>
                <td><button type="button" class="remove-row" onclick="removeRow(this)">Remove</button></td>
            \`;
        }

        function removeRow(button) {
            const row = button.parentNode.parentNode;
            row.parentNode.removeChild(row);
        }
        
        function copyToClipboard(elementId) {
            const textToCopy = document.getElementById(elementId).innerText;
            navigator.clipboard.writeText(textToCopy.trim()).then(() => {
                alert('JWT copied to clipboard!');
            }).catch(err => {
                console.error('Could not copy text: ', err);
                alert('Failed to copy token.');
            });
        }
        
        if (document.getElementById('claimsTable').getElementsByTagName('tbody')[0].rows.length === 0) {
             addRow('sub', 'user|12345');
        }
    </script>
</body>
</html>
    `;
}

// --- ROUTES ---

// GET route to display the initial form
app.get('/', (req, res) => {
    res.send(generateHtml());
});

// POST route to sign the JWT and generate QR code
app.post('/sign-jwt', async (req, res) => {
    const { claims_key, claims_value, secret } = req.body;

    if (!secret || secret.trim() === '') {
        return res.send(generateHtml([], secret, null, null, 'Symmetric key (Secret) is required.'));
    }

    const payload = {};
    const claims = []; 
    
    // 1. Process user claims
    if (Array.isArray(claims_key) && Array.isArray(claims_value)) {
        for (let i = 0; i < claims_key.length; i++) {
            const key = claims_key[i] ? claims_key[i].trim() : '';
            const value = claims_value[i] ? claims_value[i].trim() : '';

            if (key) {
                let parsedValue;
                try {
                    parsedValue = JSON.parse(value);
                } catch (e) {
                    parsedValue = value; 
                }
                
                // Prevent user from overwriting mandatory claims
                if (!['exp', 'iss'].includes(key.toLowerCase())) {
                    payload[key] = parsedValue;
                }
                
                claims.push({ key: key, value: value }); 
            }
        }
    }
    
    // 2. Add the mandatory 'exp' claim: one year from now, in seconds since epoch (Unix timestamp)
    const oneYearInMilliseconds = 365 * 24 * 60 * 60 * 1000;
    const expirationTimeMs = Date.now() + oneYearInMilliseconds;
    payload.exp = Math.floor(expirationTimeMs / 1000); 

    // 3. ADD THE MANDATORY 'iss' CLAIM
    payload.iss = JWT_ISSUER_DOMAIN;

    let signedToken = null;
    let qrCodeDataUrl = null;
    let error = null;

    try {
        // 4. Sign the JWT
        signedToken = jwt.sign(payload, secret.trim(), { algorithm: 'HS256' });
        
        // 5. Generate the QR Code Data URL
        qrCodeDataUrl = await QRCode.toDataURL(signedToken, { 
            errorCorrectionLevel: 'H', 
            type: 'image/png'
        });

    } catch (e) {
        error = 'Failed to process request: ' + e.message;
    }

    // Render the page with the result
    res.send(generateHtml(claims, secret, signedToken, qrCodeDataUrl, error));
});

// Start the server
app.listen(PORT, () => {
    console.log(`JWT Signer (Project Alef) running at http://localhost:${PORT}`);
    console.log(`Issuer (iss) set to: ${JWT_ISSUER_DOMAIN}`);
});
