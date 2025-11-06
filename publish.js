const Client = require('ssh2-sftp-client');
const fs = require('fs'); // <- Use the standard 'fs' module for readFileSync
const fsp = require('fs/promises'); // We'll keep the promises version if needed elsewhere
const path = require('path');
const { NodeSSH } = require('node-ssh'); // New dependency


// =================================================================
// ⚠️ CONFIGURATION: REPLACE THESE VALUES
// =================================================================
const PRIVATE_KEY_PATH = '/Users/antonioortells/.ssh/id_ed25519'; 

const SSH_CONFIG = {
    host: 'www.toniortells.es', // The IP address or hostname of your server
    port: 22,                       // SSH port (usually 22)
    username: 'diosgarcia',      // Your SSH username
    // Alternative for key-based authentication:
    privateKey: fs.readFileSync(PRIVATE_KEY_PATH, 'utf8'), 
};

const LOCAL_BUILD_DIR = '../dist'; // Source directory for files (e.g., build output)
const REMOTE_DEPLOY_DIR = '.';
// Command to run AFTER files are uploaded (e.g., clear cache, restart service)
const REMOTE_COMMAND = 'ls -alrth; sudo mv * /usr/share/nginx/html/; cd /usr/share/nginx/html/ ; sudo chown root:root main-simple.js styles-simple.css main-qrcode.js styles-qrcode.css; sudo chcon -Rt httpd_sys_content_t /usr/share/nginx/html/';
// =================================================================

async function deployAssets() {
    let sftpClient = new Client();
    const sshClient = new NodeSSH();
    let fileCount = 0;

    try {
        console.log(`Connecting to ${SSH_CONFIG.username}@${SSH_CONFIG.host}...`);

        // --- 1. FILE UPLOAD (Using ssh2-sftp-client) ---
        await sftpClient.connect(SSH_CONFIG);
        console.log('SFTP connection successful. Starting upload process.');

        const files = await fsp.readdir(LOCAL_BUILD_DIR);
        const filesToUpload = files.filter(
            file => file.endsWith('.js') || file.endsWith('.css')
        );

        if (filesToUpload.length === 0) {
            console.warn('No .js or .css files found in the local build directory.');
        }

        for (const file of filesToUpload) {
            const localPath = path.join(LOCAL_BUILD_DIR, file);
            const remotePath = path.join(REMOTE_DEPLOY_DIR, file);
            
            console.log(`Uploading: ${file}`);
            await sftpClient.put(localPath, remotePath);
            fileCount++;
        }

        console.log(`\n✅ Successfully uploaded ${fileCount} files.`);
        await sftpClient.end();
        console.log('SFTP connection closed.');

        // --- 2. COMMAND EXECUTION (Using node-ssh) ---
        
        // node-ssh requires a fresh connection configuration
        await sshClient.connect(SSH_CONFIG); 
        console.log(`\n⏳ Running remote command: "${REMOTE_COMMAND}"`);

        // Execute the command
        const result = await sshClient.execCommand(REMOTE_COMMAND);

        // 3. Display Command Output
        if (result.code === 0) {
            console.log(`✅ Command finished with exit code 0.`);
        } else {
            console.error(`❌ Command failed with exit code ${result.code}.`);
        }
        
        if (result.stdout) {
            console.log('Remote stdout:\n' + result.stdout.trim());
        }
        if (result.stderr) {
            console.error('Remote stderr (Error Output):\n' + result.stderr.trim());
        }

    } catch (err) {
        console.error('\n--- DEPLOYMENT FAILED ---');
        console.error(`Error Source: ${err.name || 'Connection/Execution'}`);
        console.error(`Details: ${err.message || err}`);

    } finally {
        // Ensure both clients are closed
        if (sftpClient.sftp) { await sftpClient.end(); }
        if (sshClient.isConnected()) { sshClient.dispose(); }
        console.log('\nExiting script.');
    }
}

// Ensure the script runs
deployAssets();