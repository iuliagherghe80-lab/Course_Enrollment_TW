import { readFileSync, writeFileSync } from "node:fs";

const INAINTE = "load/rezultate/baseline.json";
const DUPA = "load/rezultate/dupa-indexuri.json";
const IESIRE = "load/rezultate/grafice.svg";

const CULOARE_INAINTE = "#c0392b";
const CULOARE_DUPA = "#1e7e34";

function citestePuncte(caleFisier) {
    const continut = readFileSync(caleFisier, "utf8");
    const date = JSON.parse(continut);
    const puncte = [];
    let primaSecunda = null;

    for (const interval of date.intermediate) {
        const contoare = interval.counters;
        const rezumate = interval.summaries;

        let timpi = rezumate["http.response_time"];
        if (!timpi) {
            timpi = {};
        }

        const secunda = Math.floor(Number(interval.period) / 1000);
        if (primaSecunda === null) {
            primaSecunda = secunda;
        }

        let lansate = contoare["http.requests"];
        if (!lansate) {
            lansate = 0;
        }

        let reusite = contoare["http.codes.200"];
        if (!reusite) {
            reusite = 0;
        }

        let expirate = contoare["errors.ERR_SOCKET_TIMEOUT"];
        if (!expirate) {
            expirate = 0;
        }

        let refuzate = contoare["errors.ECONNREFUSED"];
        if (!refuzate) {
            refuzate = 0;
        }

        puncte.push({
            secunda: secunda - primaSecunda,
            lansate: lansate / 10,
            reusite: reusite / 10,
            erori: (expirate + refuzate) / 10,
            p50: timpi.p50,
            p95: timpi.p95,
        });
    }

    return puncte;
}

function maximul(serii, camp) {
    let maxim = 0;
    for (const serie of serii) {
        for (const punct of serie) {
            const valoare = punct[camp];
            if (typeof valoare === "number" && valoare > maxim) {
                maxim = valoare;
            }
        }
    }
    if (maxim === 0) {
        return 1;
    }
    return maxim;
}

function linie(puncte, camp, scalaX, scalaY, culoare, punctat, limita) {
    const bucati = [];
    let bucataCurenta = [];

    for (const punct of puncte) {
        const valoare = punct[camp];
        if (typeof valoare === "number" && valoare <= limita) {
            const x = scalaX(punct.secunda);
            const y = scalaY(valoare);
            bucataCurenta.push(x.toFixed(1) + "," + y.toFixed(1));
        } else {
            if (bucataCurenta.length > 0) {
                bucati.push(bucataCurenta);
            }
            bucataCurenta = [];
        }
    }
    if (bucataCurenta.length > 0) {
        bucati.push(bucataCurenta);
    }

    let stilPunctat = "";
    if (punctat) {
        stilPunctat = ' stroke-dasharray="5,4"';
    }

    const linii = [];
    for (const bucata of bucati) {
        linii.push(
            '<polyline fill="none" stroke="' + culoare + '" stroke-width="2.5"' +
            stilPunctat + ' points="' + bucata.join(" ") + '" />'
        );
    }
    return linii.join("\n");
}

function panou(optiuni) {
    const { titlu, unitate, sus, inaltime, serieInainte, serieDupa, campuri, maximSecunde } = optiuni;

    const STANGA = 70;
    const LATIME = 820;
    const jos = sus + inaltime;

    let maximY;
    if (optiuni.limitaY) {
        maximY = optiuni.limitaY;
    } else {
        maximY = maximul([serieInainte, serieDupa], campuri[0]) * 1.1;
    }

    function scalaX(secunda) {
        return STANGA + (secunda / maximSecunde) * LATIME;
    }
    function scalaY(valoare) {
        return jos - (valoare / maximY) * inaltime;
    }

    const parti = [];
    parti.push('<text x="' + STANGA + '" y="' + (sus - 14) +
        '" font-size="15" font-weight="600" fill="#222">' + titlu + "</text>");

    for (let i = 0; i <= 4; i = i + 1) {
        const valoare = (maximY / 4) * i;
        const y = scalaY(valoare);
        parti.push('<line x1="' + STANGA + '" y1="' + y.toFixed(1) +
            '" x2="' + (STANGA + LATIME) + '" y2="' + y.toFixed(1) +
            '" stroke="#e4e4e4" stroke-width="1" />');
        parti.push('<text x="' + (STANGA - 8) + '" y="' + (y + 4).toFixed(1) +
            '" font-size="11" fill="#777" text-anchor="end">' +
            Math.round(valoare) + "</text>");
    }
    parti.push('<text x="16" y="' + (sus + inaltime / 2) +
        '" font-size="11" fill="#777" transform="rotate(-90 16 ' +
        (sus + inaltime / 2) + ')" text-anchor="middle">' + unitate + "</text>");

    for (let s = 0; s <= maximSecunde; s = s + 30) {
        const x = scalaX(s);
        parti.push('<text x="' + x.toFixed(1) + '" y="' + (jos + 16) +
            '" font-size="11" fill="#777" text-anchor="middle">' + s + "s</text>");
    }

    parti.push('<line x1="' + STANGA + '" y1="' + jos + '" x2="' + (STANGA + LATIME) +
        '" y2="' + jos + '" stroke="#999" stroke-width="1" />');

    if (optiuni.obiectiv) {
        const yObiectiv = scalaY(optiuni.obiectiv);
        parti.push('<line x1="' + STANGA + '" y1="' + yObiectiv.toFixed(1) +
            '" x2="' + (STANGA + LATIME) + '" y2="' + yObiectiv.toFixed(1) +
            '" stroke="#2b6cb0" stroke-width="2" stroke-dasharray="8,5" />');
        parti.push('<text x="' + (STANGA + LATIME - 4) + '" y="' + (yObiectiv - 7).toFixed(1) +
            '" font-size="11" fill="#2b6cb0" text-anchor="end">obiectiv ' +
            optiuni.obiectiv + ' ms (p95)</text>');
    }

    for (let i = 0; i < campuri.length; i = i + 1) {
        const camp = campuri[i];
        const punctat = i > 0;
        parti.push(linie(serieInainte, camp, scalaX, scalaY, CULOARE_INAINTE, punctat, maximY));
        parti.push(linie(serieDupa, camp, scalaX, scalaY, CULOARE_DUPA, punctat, maximY));
    }

    return parti.join("\n");
}

const serieInainte = citestePuncte(INAINTE);
const serieDupa = citestePuncte(DUPA);

let maximSecunde = 0;
for (const serie of [serieInainte, serieDupa]) {
    for (const punct of serie) {
        if (punct.secunda > maximSecunde) {
            maximSecunde = punct.secunda;
        }
    }
}

const bucati = [];
bucati.push('<svg xmlns="http://www.w3.org/2000/svg" width="940" height="1210" font-family="system-ui, sans-serif">');
bucati.push('<rect width="940" height="1210" fill="#ffffff" />');
bucati.push('<text x="70" y="34" font-size="19" font-weight="700" fill="#111">Catalogul de cursuri — inainte si dupa indexare</text>');

bucati.push('<line x1="70" y1="56" x2="100" y2="56" stroke="' + CULOARE_INAINTE + '" stroke-width="2.5" />');
bucati.push('<text x="106" y="60" font-size="12" fill="#444">fara indexuri</text>');
bucati.push('<line x1="210" y1="56" x2="240" y2="56" stroke="' + CULOARE_DUPA + '" stroke-width="2.5" />');
bucati.push('<text x="246" y="60" font-size="12" fill="#444">cu indexuri</text>');
bucati.push('<line x1="350" y1="56" x2="380" y2="56" stroke="#777" stroke-width="2.5" stroke-dasharray="5,4" />');
bucati.push('<text x="386" y="60" font-size="12" fill="#444">linia punctata = p50</text>');

bucati.push(panou({
    titlu: "Timp de raspuns (p95 linie continua, p50 punctat)",
    unitate: "milisecunde",
    sus: 110, inaltime: 200,
    serieInainte, serieDupa,
    campuri: ["p95", "p50"],
    maximSecunde,
}));


bucati.push(panou({
    titlu: "Acelasi grafic, marit pe zona de lucru normala",
    unitate: "milisecunde",
    sus: 400, inaltime: 200,
    serieInainte, serieDupa,
    campuri: ["p95"],
    maximSecunde,
    limitaY: 1500,
    obiectiv: 800,
}));

bucati.push(panou({
    titlu: "Throughput — raspunsuri reusite pe secunda",
    unitate: "raspunsuri/s",
    sus: 690, inaltime: 200,
    serieInainte, serieDupa,
    campuri: ["reusite"],
    maximSecunde,
}));

bucati.push(panou({
    titlu: "Erori pe secunda (timeout si conexiuni refuzate)",
    unitate: "erori/s",
    sus: 980, inaltime: 200,
    serieInainte, serieDupa,
    campuri: ["erori"],
    maximSecunde,
}));

bucati.push("</svg>");

writeFileSync(IESIRE, bucati.join("\n"), "utf8");
console.log("Scris " + IESIRE);