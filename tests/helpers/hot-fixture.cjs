const {pack}=require('../../packaging/hot.cjs'),fs=require('fs'),dir=process.argv[2];
const pair=require('crypto').generateKeyPairSync('rsa',{modulusLength:3072});
const mod=Buffer.from(pair.publicKey.export({format:'jwk'}).n,'base64url').toString('base64');
fs.writeFileSync(dir+'/public.txt',mod);
for (const [name,v] of [['test','3.3.1'],['next','3.3.2']]) {
    const page='<meta name="metro-version" content="'+v+'">地图 const metroVersion = "'+v+'" window.MetroBackup.save( const localPreviewData =';
    fs.writeFileSync(dir+'/'+name+'.gzm',pack(page,pair.privateKey,mod));
}
