//  DOM - HTML-ELEMENTER

// Henter elementerne til dataindsamling
const typingArea = document.getElementById("typingArea");
const keystrokeCount = document.getElementById("keystrokeCount");
const dwellTimeDisplay = document.getElementById("dwellTime");
const flightTimeDisplay = document.getElementById("flightTime");
const resetButton = document.getElementById("resetButton");

// Henter referenceteksten og statusbeskeden
const referenceText = document.getElementById("referenceText").textContent.trim();

const typingStatus = document.getElementById("typingStatus");

// Henter elementerne til Enrollment
const saveSampleButton =document.getElementById("saveSampleButton");

const createProfileButton = document.getElementById("createProfileButton");

const sampleCount = document.getElementById("sampleCount");

const enrollmentProgress = document.getElementById("enrollmentProgress");

const enrollmentStatus = document.getElementById("enrollmentStatus");

const profileResult = document.getElementById("profileResult");

// Henter elementerne til Verification
const verifyButton = document.getElementById("verifyButton");

const thresholdInput = document.getElementById("thresholdInput");

const verificationStatus = document.getElementById("verificationStatus");

const verificationResult = document.getElementById("verificationResult");


//  API-KONFIGURATION

// Adressen på vores C# Web API
const apiUrl = "http://localhost:5062/api";

// Midlertidigt bruger-ID til testlaboratoriet
const userId = 1;

// API-endpoint til Enrollment
const enrollmentUrl =
    `${apiUrl}/Enrollment/${userId}`;

// API-endpoint til Verification
const verificationUrl =
    `${apiUrl}/Verification/${userId}`;

// Antal skriveforsøg til oprettelse af referenceprofil
const requiredSamples = 10;


// DATASTRUKTURER

// Gemmer taster, som endnu ikke er frigivet
const activeKeys = new Map();

// Arrays til biometriske tidsmålinger
let dwellTimes = [];
let flightTimes = [];

// Reference til det seneste tastetryk
let previousKey = null;

// Gemmer skriveforsøg til Enrollment
let savedSamples = [];

// Holder styr på, om referenceprofilen er oprettet
let profileCreated = false;

// Holder styr på igangværende API-requests
let isSubmitting = false;
let isVerifying = false;

// Angiver, om et skriveforsøg er ugyldigt
let invalidSample = false;


// KEYDOWN - REGISTRERING AF NEDTRYK

typingArea.addEventListener("keydown", function (event) {

    // Ignorerer automatiske gentagelser,
    // specialtaster og tekstkomposition
    if (event.repeat ||
        event.isComposing ||
        event.key.length !== 1 ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey) {

        return;
    }

    // Opretter et objekt for det aktuelle tastetryk
    const currentKey = {

        // Registrerer tidspunktet for nedtrykket
        downTime: performance.now(),

        // Frigivelsestidspunktet er endnu ukendt
        upTime: null,

        // Reference til det næste tastetryk
        nextKey: null
    };

    // Undersøger, om der findes et tidligere tastetryk
    if (previousKey !== null) {

        // Forbinder det tidligere og aktuelle tastetryk
        previousKey.nextKey = currentKey;

        // Beregner Flight Time, hvis den tidligere
        // tast allerede er frigivet
        if (previousKey.upTime !== null) {

            const flightTime =
                currentKey.downTime - previousKey.upTime;

            flightTimes.push(flightTime);
        }
    }

    // Gemmer tastetrykket i vores Map
    activeKeys.set(event.code, currentKey);

    // Opdaterer referencen til det seneste tastetryk
    previousKey = currentKey;

    // Opdaterer knappernes tilstand
    updateButtons();

});


// KEYUP - REGISTRERING AF FRIGIVELSE

typingArea.addEventListener("keyup", function (event) {

    // Finder det registrerede tastetryk
    const currentKey = activeKeys.get(event.code);

    // Afslutter funktionen, hvis tasten ikke findes
    if (!currentKey) {
        return;
    }

    // Registrerer tidspunktet for frigivelsen
    currentKey.upTime = performance.now();

    // Beregner Dwell Time
    const dwellTime =
        currentKey.upTime - currentKey.downTime;

    // Gemmer Dwell Time
    dwellTimes.push(dwellTime);

    // Håndterer overlappende tastetryk
    if (currentKey.nextKey !== null) {

        const flightTime =
            currentKey.nextKey.downTime - currentKey.upTime;

        // Flight Time kan være negativ ved overlap
        flightTimes.push(flightTime);
    }

    // Fjerner den frigivne tast fra aktive tastetryk
    activeKeys.delete(event.code);

    // Opdaterer brugergrænsefladen
    updateStatistics();
    updateButtons();

});


// STATISTISKE BEREGNINGER

// Beregner det aritmetiske gennemsnit
function calculateAverage(values) {

    // Undgår division med nul
    if (values.length === 0) {
        return 0;
    }

    // Beregner summen af værdierne
    const sum = values.reduce(
        (total, value) => total + value, 0
    );

    return sum / values.length;
}

// Formaterer tal med to decimaler
function formatNumber(value) {

    return Number(value).toLocaleString("da-DK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}


//  OPDATERING AF BIOMETRISKE MÅLINGER

function updateStatistics() {

    // Viser antallet af registrerede tastetryk
    keystrokeCount.textContent = dwellTimes.length;

    // Viser gennemsnitlig Dwell Time
    dwellTimeDisplay.textContent =
        formatNumber(calculateAverage(dwellTimes)) + " ms";

    // Viser gennemsnitlig Flight Time
    flightTimeDisplay.textContent =
        formatNumber(calculateAverage(flightTimes)) + " ms";
}


// FIXED-TEXT VALIDATION

typingArea.addEventListener("input", function () {

    // Henter brugerens indtastede tekst
    const typedText = typingArea.value;

    // Kontrollerer, om tekstfeltet er tomt
    if (typedText.length === 0) {

        typingStatus.textContent = "";

    // Kontrollerer, om referenceteksten er korrekt
    } else if (typedText === referenceText) {

        typingStatus.textContent =
            "Referenceteksten er skrevet korrekt!";

        typingStatus.style.color = "#22c55e";

    // Kontrollerer, om brugeren skriver korrekt indtil videre
    } else if (referenceText.startsWith(typedText)) {

        typingStatus.textContent =
            "Fortsæt med at skrive...";

        typingStatus.style.color = "#38bdf8";

    } else {

        // Brugeren må rette sin indtastning
        typingStatus.textContent =
            "Ret venligst din indtastning.";

        typingStatus.style.color = "#ef4444";
    }

    // Opdaterer knappernes tilstand
    updateButtons();

});


//  HÅNDTERING AF INDSÆTTELSE AF TEKST

// Forhindrer kopiering af tekst ind i tekstfeltet
typingArea.addEventListener("paste", function (event) {

    event.preventDefault();

    typingStatus.textContent =
        "Referenceteksten skal skrives manuelt.";

    typingStatus.style.color = "#ef4444";
});

// Forhindrer indsættelse gennem drag and drop
typingArea.addEventListener("drop", function (event) {

    event.preventDefault();

    typingStatus.textContent =
        "Referenceteksten skal skrives manuelt.";

    typingStatus.style.color = "#ef4444";
});

// Forhindrer andre former for automatisk tekstindsættelse
typingArea.addEventListener("beforeinput", function (event) {

    if (event.inputType === "insertFromPaste" ||
        event.inputType === "insertFromDrop" ||
        event.inputType === "insertReplacementText") {

        event.preventDefault();
    }
});


// HÅNDTERING AF FOKUS

typingArea.addEventListener("blur", function () {

    // Uafsluttede tastetryk gør forsøget ugyldigt
    if (activeKeys.size > 0) {

        invalidSample = true;

        typingStatus.textContent =
            "Uafsluttet tastetryk. Nulstil og prøv igen.";

        typingStatus.style.color = "#ef4444";
    }

    // Fjerner uafsluttede tastetryk
    activeKeys.clear();

    // Forhindrer Flight Time på tværs af fokusskift
    previousKey = null;

    updateButtons();
});


// VALIDERING AF SKRIVEFORSØG

function isSampleValid() {

    // Kontrollerer, om referenceteksten er korrekt
    const correctText =
        typingArea.value === referenceText;

    // Kontrollerer, om der er tilstrækkelige målinger
    const enoughMeasurements =
        dwellTimes.length >= referenceText.length &&
        flightTimes.length >= referenceText.length - 1;

    // Kontrollerer, om alle taster er frigivet
    const noActiveKeys =
        activeKeys.size === 0;

    // Kontrollerer, om tidsmålingerne er gyldige
    const validDwellTimes = dwellTimes.every(
        value => Number.isFinite(value) && value >= 0
    );

    const validFlightTimes = flightTimes.every(
        value => Number.isFinite(value)
    );

    // Returnerer true, hvis skriveforsøget er gyldigt
    return correctText &&
           enoughMeasurements &&
           noActiveKeys &&
           validDwellTimes &&
           validFlightTimes &&
           !invalidSample;
}


// OPDATERING AF KNAPPER

function updateButtons() {

    // Kontrollerer, om skriveforsøget er gyldigt
    const validSample = isSampleValid();

    // Kontrollerer, om API'et behandler en request
    const isBusy = isSubmitting || isVerifying;

    // Aktiverer Gem skriveforsøg
    saveSampleButton.disabled =
        !validSample ||
        savedSamples.length >= requiredSamples ||
        profileCreated ||
        isBusy;

    // Aktiverer Opret referenceprofil
    createProfileButton.disabled =
        savedSamples.length !== requiredSamples ||
        profileCreated ||
        isBusy;

    // Henter tærskelværdien
    const threshold = Number(thresholdInput.value);

    // Aktiverer Verificer skrivemønster
    verifyButton.disabled =
        !validSample ||
        !Number.isFinite(threshold) ||
        threshold <= 0 ||
        isBusy;

    // Forhindrer ændringer under en API-request
    resetButton.disabled = isBusy;
    typingArea.readOnly = isBusy;
    thresholdInput.disabled = isBusy;
}

// Opdaterer knapperne ved ændring af tærskelværdien
thresholdInput.addEventListener("input", updateButtons);


// NULSTILLING AF MÅLINGER

function resetMeasurements() {

    // Tømmer arrays med tidligere målinger
    dwellTimes = [];
    flightTimes = [];

    // Fjerner aktive tastetryk
    activeKeys.clear();

    // Nulstiller referencen til seneste tastetryk
    previousKey = null;

    // Nulstiller skriveforsøgets gyldighed
    invalidSample = false;

    // Tømmer tekstfeltet og statusbeskeden
    typingArea.value = "";
    typingStatus.textContent = "";

    // Opdaterer brugergrænsefladen
    updateStatistics();
    updateButtons();
}

// Nulstiller det aktuelle skriveforsøg ved klik
resetButton.addEventListener("click", function () {

    resetMeasurements();

    verificationStatus.textContent = "";
    verificationResult.innerHTML = "";

    // Bevarer allerede gemte Enrollment-forsøg
    if (!profileCreated) {
        enrollmentStatus.textContent = "";
    }

    typingArea.focus();
});


//  ENROLLMENT - GEM SKRIVEFORSØG

saveSampleButton.addEventListener("click", function () {

    // Kontrollerer, om forsøget kan gemmes
    if (!isSampleValid() ||
        savedSamples.length >= requiredSamples ||
        profileCreated ||
        isSubmitting ||
        isVerifying) {

        return;
    }

    // Opretter en kopi af de biometriske målinger
    const sample = {

        dwellTimes: [...dwellTimes],

        flightTimes: [...flightTimes]
    };

    // Gemmer skriveforsøget i arrayet
    savedSamples.push(sample);

    // Opdaterer antallet af gemte skriveforsøg
    sampleCount.textContent = savedSamples.length;

    // Opdaterer progress bar
    enrollmentProgress.value = savedSamples.length;

    // Viser status for registreringen
    enrollmentStatus.textContent =
        `Skriveforsøg ${savedSamples.length} af ${requiredSamples} gemt.`;

    enrollmentStatus.style.color = "#22c55e";

    // Nulstiller målingerne til næste skriveforsøg
    resetMeasurements();

    // Kontrollerer, om alle skriveforsøg er gemt
    if (savedSamples.length === requiredSamples) {

        enrollmentStatus.textContent =
            "Alle skriveforsøg er gemt. Du kan nu oprette referenceprofilen.";

    } else {

        typingArea.focus();
    }

    updateButtons();

});


//  ENROLLMENT - OPRET REFERENCEPROFIL

createProfileButton.addEventListener("click", async function () {

    // Kontrollerer, om alle skriveforsøg er gemt
    if (savedSamples.length !== requiredSamples ||
        profileCreated ||
        isSubmitting ||
        isVerifying) {

        return;
    }

    // Registrerer, at en API-request er i gang
    isSubmitting = true;

    updateButtons();

    enrollmentStatus.textContent =
        "Opretter biometrisk referenceprofil...";

    enrollmentStatus.style.color = "#38bdf8";

    try {

        // Sender skriveforsøgene til C# Web API
        const response = await fetch(enrollmentUrl, {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify(savedSamples)
        });

        // Kontrollerer HTTP-statuskoden
        if (!response.ok) {

            const errorMessage = await response.text();

            throw new Error(errorMessage);
        }

        // Modtager den biometriske referenceprofil
        const profile = await response.json();

        // Registrerer, at profilen er oprettet
        profileCreated = true;

        // Viser referenceprofilen
        displayProfile(profile);

        enrollmentStatus.textContent =
            "Din biometriske referenceprofil er oprettet!";

        enrollmentStatus.style.color = "#22c55e";

        // Fjerner de lokale kopier af Enrollment-målingerne
        savedSamples = [];

        // Bevarer visningen af den gennemførte registrering
        sampleCount.textContent = requiredSamples;
        enrollmentProgress.value = requiredSamples;

        // Klargør tekstfeltet til et nyt skriveforsøg
        resetMeasurements();

    } catch (error) {

        // Viser fejlbesked ved mislykket kommunikation
        enrollmentStatus.textContent =
            "Referenceprofilen kunne ikke oprettes: " +
            error.message;

        enrollmentStatus.style.color = "#ef4444";

    } finally {

        // Afslutter API-requesten
        isSubmitting = false;

        updateButtons();
    }

});


// VISNING AF BIOMETRISK REFERENCEPROFIL

function displayProfile(profile) {

    // Opbygger visningen af referenceprofilen
    profileResult.innerHTML = `

        <div class="profile-result">

            <h3>Din biometriske referenceprofil</h3>

            <div class="profile-meta">

                <span>Profil-ID: ${Number(profile.id)}</span>

                <span>Bruger-ID: ${Number(profile.userId)}</span>

                <span>
                    ${Number(profile.sampleCount)} skriveforsøg
                </span>

            </div>

            <div class="profile-grid">

                <div class="profile-card">

                    <span>Gennemsnitlig Dwell Time</span>

                    <h4 class="profile-value">
                        ${formatNumber(profile.averageDwellTime)}
                        <small>ms</small>
                    </h4>

                    <p class="profile-description">
                        Gennemsnitlig varighed af tastetryk
                    </p>

                </div>

                <div class="profile-card">

                    <span>Gennemsnitlig Flight Time</span>

                    <h4 class="profile-value">
                        ${formatNumber(profile.averageFlightTime)}
                        <small>ms</small>
                    </h4>

                    <p class="profile-description">
                        Gennemsnitlig tid mellem tastetryk
                    </p>

                </div>

                <div class="profile-card">

                    <span>Standardafvigelse – Dwell Time</span>

                    <h4>
                        ${formatNumber(profile.dwellTimeStandardDeviation)}
                        <small>ms</small>
                    </h4>

                    <p class="profile-description">
                        Variation i tastetrykkenes varighed
                    </p>

                </div>

                <div class="profile-card">

                    <span>Standardafvigelse – Flight Time</span>

                    <h4>
                        ${formatNumber(profile.flightTimeStandardDeviation)}
                        <small>ms</small>
                    </h4>

                    <p class="profile-description">
                        Variation i tiden mellem tastetryk
                    </p>

                </div>

            </div>

        </div>

    `;
}


// VERIFICATION - BIOMETRISK VERIFICERING

verifyButton.addEventListener("click", async function () {

    // Henter den valgte tærskelværdi
    const threshold = Number(thresholdInput.value);

    // Kontrollerer skriveforsøget og tærskelværdien
    if (!isSampleValid() ||
        !Number.isFinite(threshold) ||
        threshold <= 0 ||
        isVerifying ||
        isSubmitting) {

        return;
    }

    // Opretter et objekt med det nye skriveforsøg
    const sample = {

        dwellTimes: [...dwellTimes],

        flightTimes: [...flightTimes]
    };

    // Registrerer, at verificeringen er i gang
    isVerifying = true;

    updateButtons();

    // Fjerner tidligere verificeringsresultat
    verificationResult.innerHTML = "";

    verificationStatus.textContent =
        "Analyserer skrivemønster...";

    verificationStatus.style.color = "#38bdf8";

    try {

        // Sender skriveforsøget og tærskelværdien til API'et
        const response = await fetch(
            `${verificationUrl}?threshold=${threshold}`,
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify(sample)
            }
        );

        // Kontrollerer HTTP-statuskoden
        if (!response.ok) {

            const errorMessage = await response.text();

            throw new Error(errorMessage);
        }

        // Modtager verificeringsresultatet
        const result = await response.json();

        // Viser resultatet på hjemmesiden
        displayVerificationResult(result);

        // Nulstiller det gennemførte skriveforsøg
        resetMeasurements();

        // Viser status efter gennemført verificering
        verificationStatus.textContent =
            "Biometrisk verificering gennemført.";

        verificationStatus.style.color = "#22c55e";

    } catch (error) {

        // Viser fejlbesked ved mislykket verificering
        verificationStatus.textContent =
            "Verificeringen kunne ikke gennemføres: " +
            error.message;

        verificationStatus.style.color = "#ef4444";

    } finally {

        // Afslutter verificeringen
        isVerifying = false;

        updateButtons();
    }

});


// VISNING AF VERIFICERINGSRESULTAT

function displayVerificationResult(result) {

    // Undersøger, om skrivemønsteret accepteres
    const accepted = result.isAccepted === true;

    // Vælger design baseret på resultatet
    const resultClass = accepted
        ? "verification-accepted"
        : "verification-rejected";

    // Vælger overskrift baseret på resultatet
    const resultTitle = accepted
        ? "✓ Skrivemønster accepteret"
        : "⚠ Afvigende skrivemønster";

    // Vælger forklaring baseret på resultatet
    const resultMessage = accepted
        ? "Skrivemønsteret ligger inden for tærskelværdien."
        : "Skrivemønsteret afviger fra referenceprofilen.";

    // Opbygger visningen af verificeringsresultatet
    verificationResult.innerHTML = `

        <div class="verification-result ${resultClass}">

            <h3>${resultTitle}</h3>

            <p>${resultMessage}</p>

            <div class="profile-grid">

                <div class="profile-card">

                    <span>Distance Score</span>

                    <h4 class="distance-value">
                        ${formatNumber(result.distanceScore)}
                    </h4>

                    <p class="profile-description">
                        Samlet afvigelse fra referenceprofilen
                    </p>

                </div>

                <div class="profile-card">

                    <span>Tærskelværdi</span>

                    <h4>
                        ${formatNumber(result.threshold)}
                    </h4>

                    <p class="profile-description">
                        Maksimal accepteret afvigelse
                    </p>

                </div>

                <div class="profile-card">

                    <span>Gennemsnitlig Dwell Time</span>

                    <h4 class="profile-value">
                        ${formatNumber(result.averageDwellTime)}
                        <small>ms</small>
                    </h4>

                    <p class="profile-description">
                        Normaliseret afvigelse:
                        ${formatNumber(result.dwellTimeDistance)}
                    </p>

                </div>

                <div class="profile-card">

                    <span>Gennemsnitlig Flight Time</span>

                    <h4 class="profile-value">
                        ${formatNumber(result.averageFlightTime)}
                        <small>ms</small>
                    </h4>

                    <p class="profile-description">
                        Normaliseret afvigelse:
                        ${formatNumber(result.flightTimeDistance)}
                    </p>

                </div>

            </div>

        </div>

    `;
}

//  INDLÆSNING AF EKSISTERENDE REFERENCEPROFIL

async function loadExistingProfile() {

    isSubmitting = true;
    updateButtons();

    try {

        // Henter den gemte referenceprofil fra API'et
        const response = await fetch(enrollmentUrl, {
            method: "GET",
            cache: "no-store"
        });

        // Brugeren har endnu ingen referenceprofil
        if (response.status === 404) {

            profileCreated = false;

            enrollmentStatus.textContent =
                "Ingen referenceprofil fundet. Start registreringen.";

            enrollmentStatus.style.color = "#38bdf8";

            return;
        }

        // Kontrollerer API'ets svar
        if (!response.ok) {
            throw new Error(await response.text());
        }

        // Modtager den eksisterende referenceprofil
        const profile = await response.json();

        profileCreated = true;

        // Viser den gemte referenceprofil
        displayProfile(profile);

        // Opdaterer registreringens status
        sampleCount.textContent = profile.sampleCount;
        enrollmentProgress.value = profile.sampleCount;

        enrollmentStatus.textContent =
            "Din gemte biometriske referenceprofil er indlæst.";

        enrollmentStatus.style.color = "#22c55e";

    } catch (error) {

        enrollmentStatus.textContent =
            "Referenceprofilen kunne ikke indlæses: " +
            error.message;

        enrollmentStatus.style.color = "#ef4444";

    } finally {

        isSubmitting = false;
        updateButtons();
    }
}


// INITIALISERING

// Nulstiller målingerne ved opstart
resetMeasurements();

// Viser startværdier
sampleCount.textContent = 0;
enrollmentProgress.value = 0;

// Indlæser automatisk den gemte referenceprofil
loadExistingProfile();
