
//  API-KONFIGURATION

const apiUrl = "http://localhost:5062/api";
const authUrl = `${apiUrl}/Auth`;
const documentUrl = `${apiUrl}/Document`;

const continuousAuthUrl =
    `${apiUrl}/ContinuousAuthentication/analyse`;

// Antal tastetryk pr. biometrisk analyse
const requiredMeasurements = 30;


// HTML-ELEMENTER

const loginSection = document.getElementById("loginSection");
const portalSection = document.getElementById("portalSection");

const loginForm = document.getElementById("loginForm");
const loginButton = document.getElementById("loginButton");
const loginStatus = document.getElementById("loginStatus");

const username = document.getElementById("username");
const password = document.getElementById("password");

const employeeName = document.getElementById("employeeName");
const employeeId = document.getElementById("employeeId");

const sessionStatus = document.getElementById("sessionStatus");
const securityStatus = document.getElementById("securityStatus");
const securityWarning = document.getElementById("securityWarning");

const logoutButton = document.getElementById("logoutButton");
const portalStatus = document.getElementById("portalStatus");

// Arbejdsdokument
const documentArea = document.getElementById("documentArea");
const documentContent = document.getElementById("documentContent");
const documentLocked = document.getElementById("documentLocked");

const characterCount = document.getElementById("characterCount");
const documentStatus = document.getElementById("documentStatus");

const saveDocumentButton =
    document.getElementById("saveDocumentButton");

const unlockDocumentButton =
    document.getElementById("unlockDocumentButton");

// Biometrisk overvågning
const measurementCount = document.getElementById("measurementCount");
const analysisProgress = document.getElementById("analysisProgress");

const liveDwell = document.getElementById("liveDwell");
const liveFlight = document.getElementById("liveFlight");

const distanceScore = document.getElementById("distanceScore");
const thresholdValue = document.getElementById("thresholdValue");

const analysisCount = document.getElementById("analysisCount");
const suspiciousCount = document.getElementById("suspiciousCount");

const consecutiveDeviations =document.getElementById("consecutiveDeviations");

const monitoringBadge = document.getElementById("monitoringBadge");

const analysisResult = document.getElementById("analysisResult");
const analysisHistory = document.getElementById("analysisHistory");

// Genautentifikation
const reauthenticationModal =document.getElementById("reauthenticationModal");

const reauthenticationForm = document.getElementById("reauthenticationForm");

const reauthenticationPassword = document.getElementById("reauthenticationPassword");

const reauthenticationButton = document.getElementById("reauthenticationButton");

const reauthenticationStatus = document.getElementById("reauthenticationStatus");

const modalLogoutButton = document.getElementById("modalLogoutButton");

// Navigation til forsøgsmodulet
const experimentLink =document.querySelector('a[href="experiment.html"]');


//  DATASTRUKTURER

const activeKeys = new Map();

let recordedKeys = [];

let totalAnalyses = 0;
let totalSuspicious = 0;

let isAuthenticated = false;
let isAnalysing = false;
let isCheckingSession = false;
let isLoggingOut = false;
let isRestricted = false;
let isReauthenticating = false;
let isSavingDocument = false;
let isLoadingDocument = false;
let documentLoaded = false;

let currentSecurityState = "Trusted";

// Ignorerer svar fra tidligere sessioner
let sessionVersion = 0;

// Ignorerer forældede sikkerhedsoplysninger
let securityVersion = 0;


// FÆLLES API-FUNKTION

function apiRequest(url, method = "GET", data = null) {

    const options = {
        method: method,
        credentials: "include",
        cache: "no-store"
    };

    if (data !== null) {

        options.headers = {
            "Content-Type": "application/json"
        };

        options.body = JSON.stringify(data);
    }

    return fetch(url, options);
}


// VISNING AF LOGIN

function showLogin() {

    isAuthenticated = false;
    isRestricted = false;

    sessionVersion++;
    securityVersion++;

    documentLoaded = false;

    closeReauthenticationModal();

    portalSection.hidden = true;
    loginSection.hidden = false;

    documentArea.value = "";
    documentArea.disabled = true;

    saveDocumentButton.disabled = true;

    documentContent.hidden = false;
    documentLocked.hidden = true;

    characterCount.textContent = "0";

    password.value = "";

    documentStatus.textContent = "Afventer dokument";
    portalStatus.textContent = "";

    resetMonitoring();
}


// VISNING AF MEDARBEJDERPORTAL

function showPortal(employee) {

    isAuthenticated = true;

    loginSection.hidden = true;
    portalSection.hidden = false;

    employeeName.textContent = employee.name;

    employeeId.textContent =
        employee.userId ?? employee.id;

    loginStatus.textContent = "";
    password.value = "";

    // Anvender sikkerhedstilstanden fra backenden
    applySecurityState(
        employee.securityState,
        employee.consecutiveDeviations ?? 0,
        employee.lastAnalysisAt
    );
}


//  LOGIN

loginForm.addEventListener("submit", async function (event) {

    event.preventDefault();

    loginButton.disabled = true;

    loginStatus.textContent = "Logger ind...";
    loginStatus.style.color = "#38bdf8";

    try {

        const response = await apiRequest(
            `${authUrl}/login`,
            "POST",
            {
                username: username.value.trim(),
                password: password.value
            }
        );

        if (!response.ok) {

            throw new Error(
                response.status === 401
                    ? "Forkert brugernavn eller adgangskode."
                    : "Login kunne ikke gennemføres."
            );
        }

        sessionVersion++;
        securityVersion++;

        documentLoaded = false;
        isRestricted = false;

        resetMonitoring();

        await checkSession();

    } catch (error) {

        loginStatus.textContent = error.message;
        loginStatus.style.color = "#ef4444";

    } finally {

        password.value = "";
        loginButton.disabled = false;
    }
});


// SESSION MANAGEMENT

async function checkSession() {

    if (isCheckingSession ||
        isLoggingOut ||
        isReauthenticating) {

        return;
    }

    isCheckingSession = true;

    const currentVersion = sessionVersion;
    const currentSecurityVersion = securityVersion;

    try {

        const response = await apiRequest(
            `${authUrl}/session`
        );

        if (currentVersion !== sessionVersion ||
            isLoggingOut) {

            return;
        }

        if (response.status === 401) {

            handleExpiredSession();
            return;
        }

        if (response.status === 403) {

            lockSession();
            return;
        }

        if (!response.ok) {

            throw new Error(
                "Sessionen kunne ikke kontrolleres."
            );
        }

        const employee = await response.json();

        // Ignorerer forældede sikkerhedsoplysninger
        if (currentVersion !== sessionVersion ||
            currentSecurityVersion !== securityVersion ||
            isReauthenticating ||
            isLoggingOut) {

            return;
        }

        showPortal(employee);

        if (!isRestricted && !documentLoaded) {

            await loadDocument();
        }

    } catch (error) {

        if (currentVersion !== sessionVersion) {
            return;
        }

        // Deaktiverer dokumentet ved manglende serverkontakt
        documentArea.disabled = true;
        saveDocumentButton.disabled = true;

        if (isAuthenticated) {

            documentLoaded = false;
            documentArea.value = "";
            characterCount.textContent = "0";

            clearMeasurements();

            portalStatus.textContent =
                "Sessionen kunne ikke kontrolleres.";

            portalStatus.style.color = "#ef4444";

        } else {

            loginStatus.textContent = error.message;
            loginStatus.style.color = "#ef4444";
        }

    } finally {

        isCheckingSession = false;
    }
}


// Håndterer en udløbet eller ugyldig session
function handleExpiredSession() {

    const wasLoggedIn = isAuthenticated;

    showLogin();

    loginStatus.textContent = wasLoggedIn
        ? "Din session er ikke længere gyldig. Log ind igen."
        : "";

    loginStatus.style.color = "#ef4444";
}


//  LOGOUT

async function logout() {

    if (isLoggingOut || isReauthenticating) {
        return;
    }

    isLoggingOut = true;

    sessionVersion++;
    securityVersion++;

    logoutButton.disabled = true;
    modalLogoutButton.disabled = true;

    documentArea.disabled = true;
    saveDocumentButton.disabled = true;

    clearMeasurements();

    try {

        const response = await apiRequest(
            `${authUrl}/logout`,
            "POST"
        );

        if (!response.ok && response.status !== 401) {

            throw new Error(
                "Logout kunne ikke gennemføres."
            );
        }

        showLogin();

        loginStatus.textContent = "Du er nu logget ud.";
        loginStatus.style.color = "#22c55e";

    } catch (error) {

        portalStatus.textContent = error.message;
        portalStatus.style.color = "#ef4444";

        if (isRestricted) {

            reauthenticationStatus.textContent =
                error.message;

            reauthenticationStatus.style.color =
                "#ef4444";
        }

    } finally {

        isLoggingOut = false;

        logoutButton.disabled = false;
        modalLogoutButton.disabled = false;

        if (isAuthenticated) {
            checkSession();
        }
    }
}

logoutButton.addEventListener("click", logout);

modalLogoutButton.addEventListener("click", logout);


// STATE MACHINE - VISNING

function applySecurityState(
    state,
    deviations = 0,
    lastAnalysisAt = undefined
) {

    // En Restricted-session må ikke åbnes af et almindeligt analysesvar
    if (isRestricted && state !== "Restricted") {
        return;
    }

    currentSecurityState = state;

    consecutiveDeviations.textContent = deviations;

    securityWarning.hidden = state !== "Suspicious";

    if (state === "Restricted") {

        lockSession();
        return;
    }

    sessionStatus.textContent = "Aktiv";
    sessionStatus.className = "success";

    if (state === "Trusted") {

        securityStatus.textContent =
            lastAnalysisAt === null
                ? "Afventer målinger"
                : "Trusted";

        securityStatus.className =
            lastAnalysisAt === null
                ? "warning"
                : "success";

        consecutiveDeviations.className = "success";

    } else if (state === "Suspicious") {

        securityStatus.textContent = "Suspicious";
        securityStatus.className = "warning";

        consecutiveDeviations.className = "warning";

    } else {

        // Ukendt tilstand giver ikke dokumentadgang
        documentArea.disabled = true;
        saveDocumentButton.disabled = true;

        return;
    }

    documentContent.hidden = false;
    documentLocked.hidden = true;

    monitoringBadge.textContent = "Automatisk analyse";

    monitoringBadge.classList.remove(
        "monitoring-paused"
    );

    documentArea.disabled =
        !documentLoaded || isLoggingOut;

    saveDocumentButton.disabled =
        !documentLoaded ||
        isSavingDocument ||
        isLoggingOut;
}


// BEGRÆNSNING AF SESSION

function lockSession() {

    const wasRestricted = isRestricted;

    isRestricted = true;
    currentSecurityState = "Restricted";

    if (!wasRestricted) {
        securityVersion++;
    }

    documentLoaded = false;

    // Skjuler og fjerner dokumentindholdet
    documentArea.disabled = true;
    documentArea.value = "";

    characterCount.textContent = "0";

    saveDocumentButton.disabled = true;

    documentContent.hidden = true;
    documentLocked.hidden = false;

    securityWarning.hidden = true;

    sessionStatus.textContent = "Begrænset";
    sessionStatus.className = "danger";

    securityStatus.textContent = "Restricted";
    securityStatus.className = "danger";

    consecutiveDeviations.className = "danger";

    monitoringBadge.textContent = "Overvågning pauset";

    monitoringBadge.classList.add(
        "monitoring-paused"
    );

    analysisResult.className =
        "analysis-result rejected-result";

    analysisResult.textContent =
        "Sessionen er begrænset. Genautentifikation kræves.";

    // Stopper indsamling af biometriske målinger
    clearMeasurements();

    if (!wasRestricted) {

        openReauthenticationModal();
    }
}


//  HENT ARBEJDSDOKUMENT

async function loadDocument() {

    if (!isAuthenticated ||
        isRestricted ||
        isLoadingDocument ||
        isLoggingOut) {

        return;
    }

    isLoadingDocument = true;

    documentArea.disabled = true;
    saveDocumentButton.disabled = true;

    documentStatus.textContent = "Henter dokument...";

    const currentVersion = sessionVersion;
    const currentSecurityVersion = securityVersion;

    try {

        const response = await apiRequest(documentUrl);

        if (currentVersion !== sessionVersion ||
            currentSecurityVersion !== securityVersion) {

            return;
        }

        if (response.status === 401) {

            handleExpiredSession();
            return;
        }

        if (response.status === 403) {

            lockSession();
            return;
        }

        if (!response.ok) {

            throw new Error(
                "Dokumentet kunne ikke hentes."
            );
        }

        const result = await response.json();

        // Dokumentet må ikke vises efter en begrænsning
        if (isRestricted ||
            currentVersion !== sessionVersion ||
            currentSecurityVersion !== securityVersion) {

            return;
        }

        documentArea.value = result.content ?? "";

        characterCount.textContent = documentArea.value.length;

        documentLoaded = true;

        documentArea.disabled = false;
        saveDocumentButton.disabled = false;

        documentStatus.textContent ="Klar til indtastning";

    } catch (error) {

        if (currentVersion === sessionVersion && currentSecurityVersion === securityVersion) 
            {

            documentStatus.textContent = error.message;
        }

    } finally {

        isLoadingDocument = false;
    }
}


// GEM ARBEJDSDOKUMENT

saveDocumentButton.addEventListener(
    "click",
    async function () {

        if (!isAuthenticated ||
            isRestricted ||
            isSavingDocument ||
            !documentLoaded ||
            isLoggingOut) {

            return;
        }

        isSavingDocument = true;

        saveDocumentButton.disabled = true;

        documentStatus.textContent = "Gemmer dokument...";

        const currentVersion = sessionVersion;
        const currentSecurityVersion = securityVersion;

        // Gemmer en kopi af dokumentets aktuelle indhold
        const content = documentArea.value;

        try {

            const response = await apiRequest(
                documentUrl,
                "PUT",
                { content: content }
            );

            if (currentVersion !== sessionVersion ||
                currentSecurityVersion !== securityVersion) {

                return;
            }

            if (response.status === 401) {

                handleExpiredSession();
                return;
            }

            if (response.status === 403) {

                lockSession();
                return;
            }

            if (!response.ok) {

                throw new Error(
                    "Dokumentet kunne ikke gemmes."
                );
            }

            documentStatus.textContent =
                documentArea.value === content
                    ? "Gemt kl. " +
                      new Date().toLocaleTimeString("da-DK")
                    : "Der er nye ændringer, som ikke er gemt.";

        } catch (error) {

            if (currentVersion === sessionVersion &&
                currentSecurityVersion === securityVersion) {

                documentStatus.textContent = error.message;
            }

        } finally {

            isSavingDocument = false;

            saveDocumentButton.disabled =
                isRestricted ||
                !isAuthenticated ||
                !documentLoaded ||
                isLoggingOut;
        }
    }
);


// Opdaterer dokumentets tegnantal
documentArea.addEventListener("input", function () {

    characterCount.textContent =
        documentArea.value.length;

    documentStatus.textContent =
        "Ikke gemte ændringer";
});


//  GENAUTENTIFIKATION - POPUP

function openReauthenticationModal() {

    if (!isRestricted || !isAuthenticated) {
        return;
    }

    if (!reauthenticationModal.open) {

        reauthenticationPassword.value = "";
        reauthenticationStatus.textContent = "";

        reauthenticationModal.showModal();

        reauthenticationPassword.focus();
    }
}

function closeReauthenticationModal() {

    if (reauthenticationModal.open) {

        reauthenticationModal.close();
    }

    reauthenticationPassword.value = "";
    reauthenticationStatus.textContent = "";
}

// Forhindrer lukning med Escape
reauthenticationModal.addEventListener(
    "cancel",
    function (event) {

        event.preventDefault();
    }
);

unlockDocumentButton.addEventListener(
    "click",
    openReauthenticationModal
);


// GENAUTENTIFIKATION - API

reauthenticationForm.addEventListener(
    "submit",
    async function (event) {

        event.preventDefault();

        if (!isRestricted ||
            isReauthenticating ||
            isLoggingOut) {

            return;
        }

        isReauthenticating = true;

        reauthenticationButton.disabled = true;
        modalLogoutButton.disabled = true;

        reauthenticationStatus.textContent =
            "Kontrollerer adgangskode...";

        reauthenticationStatus.style.color = "#38bdf8";

        const currentVersion = sessionVersion;

        try {

            const response = await apiRequest(
                `${authUrl}/reauthenticate`,
                "POST",
                {
                    password: reauthenticationPassword.value
                }
            );

            if (currentVersion !== sessionVersion) {
                return;
            }

            if (response.status === 401) {

                // Kontrollerer om sessionen er udløbet,
                // eller om adgangskoden blot er forkert
                const sessionResponse = await apiRequest(
                    `${authUrl}/session`
                );

                if (currentVersion !== sessionVersion) {
                    return;
                }

                if (sessionResponse.status === 401) {

                    handleExpiredSession();
                    return;
                }

                throw new Error(
                    "Adgangskoden kunne ikke godkendes."
                );
            }

            if (!response.ok) {

                throw new Error(
                    "Genautentifikation kunne ikke gennemføres."
                );
            }

            const result = await response.json();

            if (currentVersion !== sessionVersion) {
                return;
            }

            // Adgang gendannes kun efter serverens godkendelse
            if (result.securityState !== "Trusted" ||
                result.isRestricted !== false) {

                throw new Error(
                    "Sessionen er fortsat begrænset."
                );
            }

            securityVersion++;

            isRestricted = false;
            documentLoaded = false;

            clearMeasurements();

            closeReauthenticationModal();

            applySecurityState(
                result.securityState,
                result.consecutiveDeviations ?? 0,
                null
            );

            analysisResult.className =
                "analysis-result accepted-result";

            analysisResult.textContent =
                "Genautentifikation gennemført. Adgangen er gendannet.";

            distanceScore.textContent = "–";
            distanceScore.className = "";

            portalStatus.textContent =
                "Din identitet er blevet bekræftet.";

            portalStatus.style.color = "#22c55e";

            // Henter det senest gemte dokument igen
            await loadDocument();

        } catch (error) {

            if (currentVersion === sessionVersion) {

                reauthenticationStatus.textContent =
                    error.message;

                reauthenticationStatus.style.color =
                    "#ef4444";
            }

        } finally {

            reauthenticationPassword.value = "";

            isReauthenticating = false;

            reauthenticationButton.disabled = false;
            modalLogoutButton.disabled = false;
        }
    }
);


// KEYDOWN - REGISTRERING AF TASTETRYK

documentArea.addEventListener("keydown", function (event) {

    if (!isAuthenticated ||
        isRestricted ||
        isLoggingOut ||
        document.hidden ||
        documentArea.disabled) {

        return;
    }

    // Ignorerer specialtaster og gentagelser
    if (event.repeat ||
        event.isComposing ||
        event.key.length !== 1 ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        activeKeys.has(event.code)) {

        return;
    }

    // Gemmer tidsmålinger, ikke selve bogstavet
    const currentKey = {

        downTime: performance.now(),

        upTime: null
    };

    recordedKeys.push(currentKey);

    activeKeys.set(event.code, currentKey);
});


// KEYUP - REGISTRERING AF FRIGIVELSE

documentArea.addEventListener("keyup", function (event) {

    if (isRestricted ||
        !isAuthenticated ||
        document.hidden) {

        return;
    }

    const currentKey = activeKeys.get(event.code);

    if (!currentKey) {
        return;
    }

    currentKey.upTime = performance.now();

    activeKeys.delete(event.code);

    updateProgress();

    analyseWritingPattern();
});


//  ADSKILLELSE AF MÅLINGER

// Fjerner ufuldstændige målinger,
// når brugeren forlader skrivefeltet
documentArea.addEventListener("blur", function () {

    clearMeasurements();
});

// Fjerner målinger ved faneskift
document.addEventListener("visibilitychange", function () {

    if (document.hidden) {

        clearMeasurements();

    } else if (isAuthenticated) {

        checkSession();
    }
});

// Fjerner målinger, når vinduet mister fokus
window.addEventListener("blur", function () {

    clearMeasurements();
});

function clearMeasurements() {

    recordedKeys = [];

    activeKeys.clear();

    updateProgress();
}


// STATISTISKE BEREGNINGER

// Beregner gennemsnittet
function calculateAverage(values) {

    if (values.length === 0) {
        return 0;
    }

    return values.reduce(
        (total, value) => total + value, 0
    ) / values.length;
}

// Formaterer tal med dansk talformat
function formatNumber(value) {

    return Number(value).toLocaleString("da-DK", {

        minimumFractionDigits: 2,

        maximumFractionDigits: 2
    });
}

// Udtrækker Dwell Time og Flight Time
function extractMeasurements(keys) {

    const dwellTimes = [];
    const flightTimes = [];

    for (let i = 0; i < keys.length; i++) {

        // Varigheden af det enkelte tastetryk
        dwellTimes.push(
            keys[i].upTime - keys[i].downTime
        );

        // Tiden mellem to tastetryk
        if (i > 0) {

            flightTimes.push(
                keys[i].downTime - keys[i - 1].upTime
            );
        }
    }

    return {
        dwellTimes,
        flightTimes
    };
}


//  OPDATERING AF FREMGANG

function updateProgress() {

    const completedKeys = recordedKeys.filter(
        key => key.upTime !== null
    ).length;

    const count = Math.min(
        completedKeys,
        requiredMeasurements
    );

    measurementCount.textContent = count;

    analysisProgress.value = count;
}


// CONTINUOUS AUTHENTICATION

async function analyseWritingPattern() {

    if (!isAuthenticated ||
        isRestricted ||
        isLoggingOut ||
        isReauthenticating ||
        isAnalysing ||
        document.hidden ||
        documentArea.disabled ||
        recordedKeys.length < requiredMeasurements) {

        return;
    }

    // Udvælger de første 30 tastetryk
    const keys = recordedKeys.slice(
        0,
        requiredMeasurements
    );

    // Venter på at alle taster er frigivet
    if (keys.some(key => key.upTime === null)) {
        return;
    }

    recordedKeys.splice(0, requiredMeasurements);

    const sample = extractMeasurements(keys);

    liveDwell.textContent =
        formatNumber(
            calculateAverage(sample.dwellTimes)
        ) + " ms";

    liveFlight.textContent =
        formatNumber(
            calculateAverage(sample.flightTimes)
        ) + " ms";

    isAnalysing = true;

    const currentVersion = sessionVersion;

    updateProgress();

    analysisResult.className = "analysis-result";

    analysisResult.textContent =
        "Analyserer skrivemønster...";

    try {

        const response = await apiRequest(
            continuousAuthUrl,
            "POST",
            sample
        );

        if (currentVersion !== sessionVersion) {
            return;
        }

        if (response.status === 401) {

            handleExpiredSession();
            return;
        }

        // HTTP 403 betyder begrænset adgang
        if (response.status === 403) {

            lockSession();
            return;
        }

        if (response.status === 404) {

            throw new Error(
                "Ingen Free Text-referenceprofil fundet. " +
                "Opret først en profil i testlaboratoriet."
            );
        }

        if (!response.ok) {

            throw new Error(await response.text());
        }

        const result = await response.json();

        if (currentVersion !== sessionVersion) {
            return;
        }

        // Gør tidligere sessionskontroller forældede
        securityVersion++;

        displayAnalysisResult(result);

        // Advarer hvis forsøgsresultatet ikke kunne gemmes
        if (result.experimentLoggingFailed === true) {

            portalStatus.textContent =
                "ADVARSEL: Forsøgsmålingen kunne ikke gemmes. " +
                "Forsøget skal kontrolleres.";

            portalStatus.style.color = "#ef4444";
        }

    } catch (error) {

        if (currentVersion !== sessionVersion ||
            isRestricted) {

            return;
        }

        securityStatus.textContent = "Analyse utilgængelig";
        securityStatus.className = "warning";

        analysisResult.textContent = error.message;

        analysisResult.className =
            "analysis-result rejected-result";

    } finally {

        isAnalysing = false;

        updateProgress();

        // Behandler eventuelle nye målinger
        if (isAuthenticated &&
            !isRestricted &&
            !document.hidden) {

            analyseWritingPattern();
        }
    }
}


// VISNING AF ANALYSERESULTAT

function displayAnalysisResult(result) {

    totalAnalyses++;

    analysisCount.textContent = totalAnalyses;

    distanceScore.textContent =
        formatNumber(result.distanceScore);

    thresholdValue.textContent =
        formatNumber(result.threshold);

    liveDwell.textContent =
        formatNumber(result.averageDwellTime) + " ms";

    liveFlight.textContent =
        formatNumber(result.averageFlightTime) + " ms";

    if (result.isAccepted === true) {

        distanceScore.className = "success";

        analysisResult.className =
            "analysis-result accepted-result";

        analysisResult.textContent =
            "Skrivemønsteret ligger inden for tærskelværdien.";

    } else {

        totalSuspicious++;

        suspiciousCount.textContent = totalSuspicious;

        distanceScore.className = "danger";

        analysisResult.className =
            "analysis-result rejected-result";

        analysisResult.textContent =
            "Mistanke om sessionsovertagelse. " +
            "Skrivemønsteret afviger fra referenceprofilen.";
    }

    // Gemmer analysen i den lokale visningshistorik
    addAnalysisToHistory(result);

    // Backenden bestemmer sikkerhedstilstanden
    applySecurityState(
        result.securityState,
        result.consecutiveDeviations,
        result.createdAt
    );
}


// ANALYSEHISTORIK

function addAnalysisToHistory(result) {

    const row = document.createElement("tr");

    const time = result.createdAt
        ? new Date(result.createdAt).toLocaleTimeString("da-DK")
        : new Date().toLocaleTimeString("da-DK");

    const values = [

        time,

        formatNumber(result.averageDwellTime) + " ms",

        formatNumber(result.averageFlightTime) + " ms",

        formatNumber(result.distanceScore),

        result.securityState
    ];

    values.forEach(function (value, index) {

        const cell = document.createElement("td");

        cell.textContent = value;

        if (index === 4) {

            if (result.securityState === "Trusted") {

                cell.className = "success";

            } else if (result.securityState === "Suspicious") {

                cell.className = "warning";

            } else {

                cell.className = "danger";
            }
        }

        row.appendChild(cell);
    });

    analysisHistory.prepend(row);
}


//  NULSTILLING AF OVERVÅGNING

function resetMonitoring() {

    clearMeasurements();

    totalAnalyses = 0;
    totalSuspicious = 0;

    currentSecurityState = "Trusted";

    liveDwell.textContent = "–";
    liveFlight.textContent = "–";

    distanceScore.textContent = "–";
    distanceScore.className = "";

    thresholdValue.textContent = "2,50";

    analysisCount.textContent = "0";
    suspiciousCount.textContent = "0";

    consecutiveDeviations.textContent = "0";
    consecutiveDeviations.className = "";

    securityStatus.textContent = "Afventer målinger";
    securityStatus.className = "warning";

    securityWarning.hidden = true;

    monitoringBadge.textContent = "Automatisk analyse";

    monitoringBadge.classList.remove(
        "monitoring-paused"
    );

    analysisResult.className = "analysis-result";

    analysisResult.textContent =
        "Afventer tilstrækkelige biometriske målinger.";

    analysisHistory.innerHTML = "";
}


// NAVIGATION TIL FORSØGSMODULET

if (experimentLink) {

    experimentLink.addEventListener("click", function (event) {

        // Forhindrer navigation under en igangværende analyse
        if (isAnalysing) {

            event.preventDefault();

            portalStatus.textContent =
                "Vent til den igangværende analyse er færdig, " +
                "før du åbner forsøgsmodulet.";

            portalStatus.style.color = "#f59e0b";

            return;
        }

        // Fjerner resterende tastetryk inden navigation
        clearMeasurements();
    });
}


// LØBENDE SESSIONSKONTROL

setInterval(function () {

    if (isAuthenticated &&
        !isLoggingOut &&
        !isReauthenticating) {

        checkSession();
    }

}, 15000);


// INITIALISERING
resetMonitoring();

checkSession();
