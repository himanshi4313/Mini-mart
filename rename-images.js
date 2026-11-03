const fs = require("fs");
const path = require("path");

const imgDir = path.join(__dirname, "images");

// Old name → New clean name (no underscore, no capital, no space)
const renames = {
    "denver_deo.jpg":      "denverdeo.jpg",
    "aashirvaad_aata.jpg": "aashirvaadaata.jpg",
    "Soya.jpg":            "soya.jpg",
    "mr_white_surf.jpg":   "mrwhitesurf.jpg",
    "Tide.jpg":            "tide.jpg",
    "jo_soap.jpg":         "josoap.jpg",
    "ponds_lotion.jpg":    "pondslotion.jpg",
    "fair_lovely.jpg":     "fairlovely.jpg",
    "doburredp.jpg":       "daburredp.jpg",
    "gooddaycashew.jpd":   "goodday.jpg",
    "Soya15.jpg":          "soya15.jpg",
    "Soya5.jpg":           "soya5.jpg",
};

let done = 0;
for (const [oldName, newName] of Object.entries(renames)) {
    const oldPath = path.join(imgDir, oldName);
    const newPath = path.join(imgDir, newName);
    if (fs.existsSync(oldPath) && oldName !== newName) {
        fs.copyFileSync(oldPath, newPath);
        console.log(`Renamed: ${oldName} → ${newName}`);
        done++;
    }
}
console.log(`\nDone! ${done} files renamed/copied`);
