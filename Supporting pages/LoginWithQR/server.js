const express = require('express');
const bodyParser = require('body-parser');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = 3002; // Port set to 3001

app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());

// =====================================================================
// !! CONFIGURATION FILLED IN AS REQUESTED !!
// =====================================================================
const AUTH0_DOMAIN = 'aoh-uk.wemea-tam.com';
const AUTH0_CLIENT_ID = 'kfHuEHryOppa6DYjt7lNfiuVsD4K7Ydz';
const AUTH0_CLIENT_SECRET = 'DhZ6SOddbokKzKUSelF1rRkvnyaiHKnhsyPS7KRIKHpHdchMXBKoUX1SyHHyyBk9';
const AUTH0_AUDIENCE = 'urn:aud:something';
const AUTH0_TOKEN_ENDPOINT = `https://${AUTH0_DOMAIN}/oauth/token`;
// =====================================================================

// --- START OF NEW CODE ---
// 1. DEFINE CALLBACK URL (Necessary for the new routes)
const CALLBACK_URL = `http://localhost:${PORT}/auth-callback`;

// 2. NEW ROUTE: Handles the redirect back from Auth0
app.get('/auth-callback', (req, res) => {
    // This route handles the redirect from Auth0, receives the 'code' parameter,
    // and exchanges it for tokens on the server side.
    const authCode = req.query.code;
    const error = req.query.error_description || req.query.error;

    if (error) {
        // Handle error from Auth0 (e.g., user denied)
        req.app.locals.exchangeResults = { error: `Auth0 Login Error: ${error}` };
        return res.redirect('/');
    }

    if (!authCode) {
        req.app.locals.exchangeResults = { error: 'Auth0 Login Failed: Authorization code missing.' };
        return res.redirect('/');
    }

    // Initiate Server-Side Code Exchange (This is the complex part that needs the client_secret)
    const tokenExchangeData = {
        grant_type: 'authorization_code',
        client_id: AUTH0_CLIENT_ID,
        client_secret: AUTH0_CLIENT_SECRET, // Used for server-side exchange
        code: authCode,
        redirect_uri: CALLBACK_URL,
        // Since Auth0.js is not used here to store PKCE, we omit code_verifier
    };

    fetch(AUTH0_TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(tokenExchangeData).toString(),
    })
    .then(response => response.json())
    .then(tokenSet => {
        if (tokenSet.error) {
            req.app.locals.exchangeResults = { error: `Auth0 Exchange Error: ${tokenSet.error_description || tokenSet.error}` };
        } else {
            // Success: Store the tokens and claims for display
            req.app.locals.exchangeResults = {
                idToken: tokenSet.id_token,
                idTokenClaims: decodeToken(tokenSet.id_token),
                dbLoginAccessToken: tokenSet.access_token,
                error: null
            };
        }
        res.redirect('/');
    })
    .catch(e => {
        req.app.locals.exchangeResults = { error: `Server Network Failure during code exchange: ${e.message}` };
        res.redirect('/');
    });
});
// --- END OF NEW CODE ---

// --- Helper Functions and HTML Generation ---

/**
 * Decodes a JWT and returns its payload (claims).
 */
function decodeToken(token) {
    try {
        const decoded = jwt.decode(token, { complete: false });
        return decoded;
    } catch (e) {
        return { error: 'Invalid JWT format or structure.', details: e.message };
    }
}

/**
 * Generates the main HTML page containing all client-side logic.
 */
function generateHtml(result = {}) {
    const jsQrCdn = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js";
    const Auth0JsCdn = "https://cdn.auth0.com/js/auth0/9.28.0/auth0.min.js";

    const escapeHtml = (unsafe) => {
        if (!unsafe) return '';
        return unsafe.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
    };

    const originalJwt = escapeHtml(result.originalJwt || '');
    const idToken = escapeHtml(result.idToken || '');
    const originalClaims = result.originalClaims ? JSON.stringify(result.originalClaims, null, 2) : 'N/A';
    const idTokenClaims = result.idTokenClaims ? JSON.stringify(result.idTokenClaims, null, 2) : 'N/A';
    const error = escapeHtml(result.error || '');

    // NEW: Variables for the successful Login Flow results
    const dbLoginIdToken = escapeHtml(result.dbLoginIdToken || '');
    const dbLoginIdTokenClaims = result.dbLoginIdTokenClaims ? JSON.stringify(result.dbLoginIdTokenClaims, null, 2) : 'N/A';
    const dbLoginAccessToken = escapeHtml(result.dbLoginAccessToken || '');
    const isDbLogin = !!dbLoginIdToken;

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Token Exchange & QR Login</title>
    <style>
        body { font-family: sans-serif; padding: 20px; max-width: 1000px; margin: auto; }
        h1 { color: #333; }
        .button-container { margin-bottom: 30px; }
        .action-button { 
            padding: 10px 20px; 
            font-size: 16px; 
            cursor: pointer; 
            margin-right: 15px;
            border: 1px solid #007bff;
            background-color: #007bff;
            color: white;
            border-radius: 5px;
        }
        .db-button { 
            background-color: #5cb85c; /* Existing style */
            border-color: #4cae4c; 
        }
        /* ADDED: Red style for the Logout button */
        .logout-button {
            background-color: #dc3545;
            border-color: #dc3545;
        }
        .scanner-view {
            display: none;
            margin-top: 20px;
            text-align: center;
        }
        #video {
            width: 100%;
            max-width: 400px;
            height: auto;
            border: 2px solid #007bff;
        }
        #results {
            margin-top: 20px;
            padding: 15px;
            border-radius: 5px;
            background-color: #f0f0f0;
        }
        .token-section {
            margin-bottom: 30px;
            border: 1px solid #ccc;
            padding: 15px;
            background: #fff;
            border-radius: 5px;
        }
        .token-section h3 { margin-top: 0; border-bottom: 1px solid #eee; padding-bottom: 5px; }
        .token-value {
            font-size: 10pt;
            white-space: pre-wrap;
            word-break: break-all;
            background: #eee;
            padding: 8px;
            border-radius: 3px;
        }
        .claims-box {
            font-family: monospace;
            font-size: 9pt;
            background: #272822;
            color: #f8f8f2;
            padding: 15px;
            overflow-x: auto;
            border-radius: 3px;
        }
        .error-message { color: red; font-weight: bold; margin-bottom: 10px; }
        #loadingMessage {
            color: white;
            padding: 10px;
            background: rgba(0,0,0,0.5);
            margin-top: 10px;
        }
    </style>
    <script src="${Auth0JsCdn}"></script>
</head>
<body>

    <h1>Authentication & Token Exchange</h1>
    <p class="error-message">${error}</p>

    <div class="button-container">
        <button class="action-button" onclick="startAuthorization()">Login with Custom DB</button>
        <button class="action-button" onclick="startTokenExchange()">Login with Token Exchange</button>
        <button class="action-button logout-button" onclick="logoutFromAuth0()">Logout</button>
    </div>

    <div id="scannerView" class="scanner-view">
        <h2>Scan JWT QR Code</h2>
        <video id="video" autoplay playsinline></video>
        <div id="loadingMessage">
            ⏳ Accessing camera... Please hold your JWT QR code to the camera.
        </div>
        <canvas id="canvas" style="display: none;"></canvas>
    </div>

    <div id="results">
        <h2>Token Exchange Results</h2>
        <p id="outputMessage">Awaiting scan...</p>
        
        ${originalJwt ? `
        <div class="token-section">
            <h3>1. Original Scanned JWT (Subject Token)</h3>
            <div class="token-value">${originalJwt}</div>
            <p><strong>Decoded Claims:</strong></p>
            <pre class="claims-box">${originalClaims}</pre>
        </div>` : ''}

        ${idToken ? `
        <div class="token-section">
            <h3>2. Received ID Token from Auth0</h3>
            <div class="token-value">${idToken}</div>
            <p><strong>Decoded Claims:</strong></p>
            <pre class="claims-box">${idTokenClaims}</pre>
        </div>` : ''}

    </div>

    <script src="${jsQrCdn}"></script>

    <script>
        var auth0 = new auth0.WebAuth({
          domain: '${AUTH0_DOMAIN}',
          clientID: '${AUTH0_CLIENT_ID}',
          responseType: 'code',
          // FIX: Use the server's defined callback path
          redirectUri: 'http://localhost:${PORT}/auth-callback' 
        });

        const video = document.getElementById("video");
        const canvasElement = document.getElementById("canvas");
        const canvas = canvasElement.getContext("2d");
        const loadingMessage = document.getElementById("loadingMessage");
        const outputMessage = document.getElementById("outputMessage");
        const scannerView = document.getElementById("scannerView");
        

        let stream = null;
        let scanning = false;
        let animationFrameId = 0;

        function startAuthorization() {
            auth0.authorize(
                {
                    connection: 'QR-Login'
                }
            );
        }

        function logoutFromAuth0() {
            // Logout and redirect back to the app's root to clear the display
            auth0.logout({
                returnTo: window.location.origin,
                client_id: '${AUTH0_CLIENT_ID}'
            });
        }
   
        function startTokenExchange() {
            document.querySelector('.error-message').textContent = '';
            document.getElementById("results").innerHTML = '<h2>Token Exchange Results</h2><p id="outputMessage">Awaiting scan...</p>';
            
            scannerView.style.display = 'block';
            outputMessage.textContent = 'Awaiting scan...';
            
            navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } })
                .then(function(cameraStream) {
                    stream = cameraStream;
                    video.srcObject = cameraStream;
                    video.setAttribute("playsinline", true);
                    video.play();
                    requestAnimationFrame(tick);
                    scanning = true;
                })
                .catch(function(err) {
                    loadingMessage.textContent = "🚫 Error accessing camera: " + (err.name || 'Unknown Error');
                    scanning = false;
                });
        }
        
        function stopCamera() {
            if (stream) {
                stream.getTracks().forEach(track => track.stop());
                stream = null;
            }
            scanning = false;
            scannerView.style.display = 'none';
        }
        
        async function sendTokenToServer(jwtToken) {
            outputMessage.textContent = '⏳ JWT Captured! Initiating Token Exchange with Auth0...';
            
            try {
                const response = await fetch('/exchange-token', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ jwt: jwtToken })
                });

                const result = await response.json();

                if (response.ok) {
                    window.location.reload(true); 
                } else {
                    outputMessage.textContent = '❌ Exchange Failed!';
                    document.querySelector('.error-message').textContent = \`Server Error: \${result.error || 'Unknown error'}\`;
                }
            } catch (e) {
                outputMessage.textContent = '❌ Network Error!';
                document.querySelector('.error-message').textContent = \`Network error communicating with server: \${e.message}\`;
            }
        }

        function tick() {
            if (!scanning) return;
            
            if (video.readyState === video.HAVE_ENOUGH_DATA) {
                canvasElement.height = video.videoHeight;
                canvasElement.width = video.videoWidth;
                canvas.drawImage(video, 0, 0, canvasElement.width, canvasElement.height);
                const imageData = canvas.getImageData(0, 0, canvasElement.width, canvasElement.height);
                
                const code = jsQR(imageData.data, imageData.width, imageData.height, {
                    inversionAttempts: "dontInvert",
                });

                if (code) {
                    stopCamera();
                    sendTokenToServer(code.data);
                    return;
                }
            }

            requestAnimationFrame(tick);
        }
        
        const serverData = ${JSON.stringify(result)};
        if (serverData.originalJwt) {
            document.addEventListener('DOMContentLoaded', () => {
                outputMessage.textContent = serverData.error 
                    ? \`❌ Token Exchange Failed: \${serverData.error}\` 
                    : '✅ Token Exchange Successful! (Scroll down for details)';
            });
        }
        
        window.addEventListener('beforeunload', stopCamera);
    </script>
</body>
</html>
    `;
}

// --- EXPRESS ROUTES ---

// GET route to serve the main HTML page
app.get('/', (req, res) => {
    const results = req.app.locals.exchangeResults || {};
    req.app.locals.exchangeResults = null;
    res.send(generateHtml(results));
});

// POST route to handle the token exchange request from the client
app.post('/exchange-token', async (req, res) => {
    const originalJwt = req.body.jwt;

    if (!originalJwt) {
        return res.status(400).json({ error: 'JWT token not provided in request body.' });
    }

    const exchangeData = {
        grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
        client_id: AUTH0_CLIENT_ID,
        client_secret: AUTH0_CLIENT_SECRET,
        subject_token: originalJwt,

        // CUSTOM REQUEST: Use the user-defined token type
        subject_token_type: 'urn:tokenexchange:test',

        // PARAMETER REMOVED: requested_token_type is now omitted, relying on Auth0's default behavior

        audience: AUTH0_AUDIENCE,
        scope: 'openid profile email',
    };

    // Convert object to URL-encoded string for the request body
    const requestBody = new URLSearchParams(exchangeData).toString();

    // CUSTOM ACTION: Print the request body to the console
    console.log("--- Token Exchange Request Body ---");
    console.log(requestBody);
    console.log("---------------------------------");


    let result = {
        originalJwt: originalJwt,
        originalClaims: decodeToken(originalJwt),
        idToken: null,
        idTokenClaims: null,
        error: null,
    };

    try {
        const auth0Response = await fetch(AUTH0_TOKEN_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: requestBody,
        });

        // Check for non-JSON or other immediate network issues
        if (!auth0Response.headers.get('content-type').includes('application/json')) {
            const textResponse = await auth0Response.text();
            if (!auth0Response.ok) {
                throw new Error(`Auth0 responded with HTTP ${auth0Response.status}. Non-JSON body: ${textResponse.substring(0, 100)}...`);
            }
        }

        const tokenSet = await auth0Response.json();

        // Check for Auth0 protocol error (e.g., invalid_client, invalid_grant)
        if (!auth0Response.ok) {
            const specificError = tokenSet.error_description || tokenSet.error || 'Unknown Auth0 error.';
            result.error = `Auth0 Protocol Error (${auth0Response.status}): ${specificError}`;
        } else {
            // Success
            result.idToken = tokenSet.id_token;
            result.idTokenClaims = decodeToken(tokenSet.id_token);
            result.error = null;
        }

    } catch (e) {
        // Catch Network/Fetch errors
        let specificMessage = e.message;
        if (e.cause && e.cause.code) {
            specificMessage = `Code: ${e.cause.code}. Details: ${e.message}`;
        }
        result.error = `Server Network/Connection Failure: ${specificMessage}`;
    }

    req.app.locals.exchangeResults = result;
    res.status(200).json({ status: 'Token exchange attempted' });
});

// Start the server
app.listen(PORT, () => {
    console.log(`QR Login App running at http://localhost:${PORT}`);
    console.log(`Server is listening on port ${PORT}. Access the app at http://localhost:3002`);
});
