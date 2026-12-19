// Signed content package. Never publish the signing key.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const keyFile = path.join(root, '.local', 'hot-signing.pem');
const publicFile = path.join(__dirname, 'hot-public.txt');
const shell = '3.3.0';
function init() {
    if (fs.existsSync(publicFile) || fs.existsSync(keyFile)) throw Error('Signing identity already exists');
    const pair = crypto.generateKeyPairSync('rsa', {modulusLength:3072});
    fs.mkdirSync(path.dirname(keyFile), {recursive:true});
    fs.writeFileSync(keyFile, pair.privateKey.export({format:'pem',type:'pkcs8'}), {flag:'wx',mode:0o600});
    const modulus = Buffer.from(pair.publicKey.export({format:'jwk'}).n, 'base64url');
    fs.writeFileSync(publicFile, modulus.toString('base64')+'\n', {flag:'wx'});
}
function pack(html, key, modulus) {
    const version = html.match(/<meta name="metro-version" content="(\d+\.\d+\.\d+)">/)?.[1];
    if (!version || !html.includes('const metroVersion = "'+version+'"') ||
        !html.includes('window.MetroBackup.save(') || !html.includes('const localPreviewData ='))
        throw Error('Expected native map.html with matching versions');
    const payload = Buffer.from('GZM1 '+shell+' v'+version+'\n'+html);
    const signature = crypto.sign('sha256', payload, key);
    const pub = crypto.createPublicKey({key:{kty:'RSA',n:Buffer.from(modulus,'base64').toString('base64url'),e:'AQAB'},format:'jwk'});
    if (signature.length !== 384 || !crypto.verify('sha256',payload,pub,signature)) throw Error('Signing key mismatch');
    if (payload.length + signature.length > 4194304) throw Error('Content exceeds 4 MiB');
    return Buffer.concat([signature,payload]);
}
if (require.main === module) {
    if (process.argv[2] === '--init') init();
    else {
        const bytes = pack(fs.readFileSync(process.argv[2],'utf8'),fs.readFileSync(keyFile),fs.readFileSync(publicFile,'utf8').trim());
        fs.writeFileSync(path.join(root,'.local','release','GuangzhouMetro-'+shell+'.gzm'),bytes);
    }
}
module.exports = {pack};
