const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const sourceDirectory = path.join(projectRoot, 'fontend');
const outputDirectory = path.join(projectRoot, 'dist');
const projectUrl = process.env.MYTASKS_SUPABASE_URL;
const publishableKey = process.env.MYTASKS_SUPABASE_PUBLISHABLE_KEY;

if (!projectUrl || !publishableKey) {
    throw new Error('Set MYTASKS_SUPABASE_URL and MYTASKS_SUPABASE_PUBLISHABLE_KEY in the deployment environment.');
}

fs.rmSync(outputDirectory, { recursive: true, force: true });
fs.mkdirSync(outputDirectory, { recursive: true });

for (const entry of fs.readdirSync(sourceDirectory, { withFileTypes: true })) {
    if (entry.name === 'supabase-config.js' || entry.name === 'supabase-config.example.js') continue;
    const sourcePath = path.join(sourceDirectory, entry.name);
    const outputPath = path.join(outputDirectory, entry.name);
    if (entry.isDirectory()) {
        fs.cpSync(sourcePath, outputPath, { recursive: true });
    } else {
        fs.copyFileSync(sourcePath, outputPath);
    }
}

const config = { url: projectUrl, publishableKey };
fs.writeFileSync(
    path.join(outputDirectory, 'supabase-config.js'),
    `window.MYTASKS_SUPABASE_CONFIG = ${JSON.stringify(config, null, 2)};\n`,
    { mode: 0o600 }
);
