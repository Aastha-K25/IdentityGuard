//  API-ENDPOINTS

const apiUrl = "http://localhost:5062/api";

const authUrl = `${apiUrl}/Auth`;
const experimentUrl = `${apiUrl}/Experiment`;


// HTML-ELEMENTER

const sessionStatus = document.getElementById("sessionStatus");

const loginRequired = document.getElementById("loginRequired");

const experimentContent = document.getElementById("experimentContent");

const experimentForm = document.getElementById("experimentForm");

const participantId = document.getElementById("participantId");

const experimentType =document.getElementById("experimentType");

const experimentStatus = document.getElementById("experimentStatus");

const startExperimentButton =document.getElementById("startExperimentButton");

const activeExperimentSection =document.getElementById("activeExperimentSection");

const activeExperimentStatus =document.getElementById("activeExperimentStatus");

const registerTakeoverButton = document.getElementById("registerTakeoverButton");

const endExperimentButton = document.getElementById("endExperimentButton");

const experimentHistory = document.getElementById("experimentHistory");

const refreshExperimentsButton =document.getElementById("refreshExperimentsButton");

const experimentDetailsSection =document.getElementById("experimentDetailsSection");

const experimentDetails =document.getElementById("experimentDetails");

const measurementHistory =document.getElementById("measurementHistory");

const closeDetailsButton = document.getElementById("closeDetailsButton");


// SYSTEMETS TILSTAND

let activeExperiment = null;

let isAuthenticated = false;

let isRestricted = false;

let isRefreshing = false;

let isBusy = false;

let currentSecurityState = null;


//  API-REQUESTS

async function apiRequest(
    url,
    method = "GET",
    data = null
) {
    const options = {
        method: method,

        // Sender brugerens autentifikationscookie
        credentials: "include",

        cache: "no-store"
    };

    if (data !== null) {
        options.headers = {
            "Content-Type": "application/json"
        };

        options.body = JSON.stringify(data);
    }

    return await fetch(url, options);
}


//  HJÆLPEFUNKTIONER

// Viser en statusbesked
function setStatus(element, message, type = "") {
    element.textContent = message;
    element.className = `status ${type}`;
}

// Opdaterer tekst i et HTML-element
function setText(id, value) {
    document.getElementById(id).textContent = value;
}

// Formaterer dato og tidspunkt
function formatDate(value) {
    if (!value) {
        return "-";
    }

    return new Date(value).toLocaleString("da-DK");
}

// Formaterer biometriske målinger
function formatNumber(value) {
    if (value === null || value === undefined) {
        return "-";
    }

    return Number(value).toFixed(2);
}

// Formaterer tid i sekunder
function formatSeconds(value) {
    if (value === null || value === undefined) {
        return "-";
    }

    return `${Number(value).toFixed(2)} sek.`;
}

// Henter en fejlbesked fra API'et
async function getErrorMessage(response) {
    const message = await response.text();

    return message || `HTTP-fejl: ${response.status}`;
}

// Opretter en status-badge
function createBadge(text, type) {
    const badge = document.createElement("span");

    badge.className = `badge ${type}`;

    badge.textContent = text;

    return badge;
}

// Opretter en tabelcelle
function createCell(value) {
    const cell = document.createElement("td");

    if (value instanceof HTMLElement) {
        cell.appendChild(value);
    } else {
        cell.textContent = value ?? "-";
    }

    return cell;
}

// Viser en tom tabel
function showEmptyTable(table, columns, message) {
    table.replaceChildren();

    const row = document.createElement("tr");

    const cell = document.createElement("td");

    cell.colSpan = columns;
    cell.textContent = message;

    row.appendChild(cell);
    table.appendChild(row);
}

// Konverterer sikkerhedstilstand fra API'et
function getSecurityState(value) {
    const states = {
        0: "Trusted",
        1: "Suspicious",
        2: "Restricted"
    };

    return states[value] ?? value ?? "Ukendt";
}

// Opdaterer knappernes tilgængelighed
function updateButtons() {
    startExperimentButton.disabled =
        isBusy ||
        !isAuthenticated ||
        isRestricted ||
        currentSecurityState !== "Trusted" ||
        activeExperiment !== null;

    registerTakeoverButton.disabled =
        isBusy ||
        !isAuthenticated ||
        isRestricted ||
        activeExperiment === null ||
        activeExperiment.isLegitimateUser ||
        Boolean(activeExperiment.takeoverAt);

    endExperimentButton.disabled =
        isBusy ||
        !isAuthenticated ||
        isRestricted ||
        activeExperiment === null;

    participantId.disabled =
        isBusy || activeExperiment !== null;

    experimentType.disabled =
        isBusy || activeExperiment !== null;

    refreshExperimentsButton.disabled =
        isBusy || isRefreshing;
}


// KONTROL AF BRUGERENS SESSION

function hideExperimentData() {
    experimentContent.hidden = true;

    activeExperimentSection.hidden = true;

    experimentDetailsSection.hidden = true;

    activeExperiment = null;

    experimentDetails.replaceChildren();

    measurementHistory.replaceChildren();

    experimentHistory.replaceChildren();

    updateButtons();
}

async function checkSession() {
    try {
        const response = await apiRequest(
            `${authUrl}/session`
        );

        // Brugeren er ikke logget ind
        if (response.status === 401) {
            isAuthenticated = false;
            isRestricted = false;
            currentSecurityState = null;

            hideExperimentData();

            loginRequired.hidden = false;

            setStatus(
                sessionStatus,
                "Du er ikke logget ind.",
                "warning"
            );

            return false;
        }

        if (!response.ok) {
            throw new Error(
                await getErrorMessage(response)
            );
        }

        const session = await response.json();

        isAuthenticated = true;

        isRestricted = session.isRestricted;

        currentSecurityState = session.securityState;

        loginRequired.hidden = true;

        // Beskytter forsøgsdata ved Restricted
        if (isRestricted) {
            hideExperimentData();

            setStatus(
                sessionStatus,
                "Sessionen er begrænset. " +
                "Gå til medarbejderportalen og genautentificer.",
                "error"
            );

            return false;
        }

        experimentContent.hidden = false;

        setStatus(
            sessionStatus,
            `Logget ind som ${session.name} | ` +
            `Sikkerhedstilstand: ${currentSecurityState}`,
            currentSecurityState === "Suspicious"
                ? "warning"
                : "success"
        );

        updateButtons();

        return true;

    } catch (error) {
        isAuthenticated = false;
        currentSecurityState = null;

        hideExperimentData();

        setStatus(
            sessionStatus,
            "Kunne ikke kontrollere sessionen: " +
            error.message,
            "error"
        );

        return false;
    }
}


//  START NYT FORSØG

experimentForm.addEventListener(
    "submit",
    async function (event) {

        event.preventDefault();

        if (isBusy || isRefreshing) {
            return;
        }

        isBusy = true;
        updateButtons();

        try {
            if (!(await checkSession())) {
                return;
            }

            const id = participantId.value.trim();

            // Tillader kun pseudonyme deltager-ID'er
            if (!/^P\d{2,5}$/i.test(id)) {
                throw new Error(
                    "Anvend et deltager-ID som P00 eller P01."
                );
            }

            const data = {
                participantId: id.toUpperCase(),

                isLegitimateUser:
                    experimentType.value === "legitimate"
            };

            const response = await apiRequest(
                `${experimentUrl}/start`,
                "POST",
                data
            );

            if (!response.ok) {
                throw new Error(
                    await getErrorMessage(response)
                );
            }

            activeExperiment = await response.json();

            displayActiveExperiment(activeExperiment);

            setStatus(
                experimentStatus,
                "Forsøget er startet.",
                "success"
            );

            await loadExperiments();

        } catch (error) {
            setStatus(
                experimentStatus,
                error.message,
                "error"
            );
        } finally {
            isBusy = false;
            updateButtons();
        }
    }
);


// HENT AKTIVT FORSØG
async function loadActiveExperiment() {
    const response = await apiRequest(
        `${experimentUrl}/active`
    );

    // Der findes intet aktivt forsøg
    if (response.status === 404) {
        activeExperiment = null;

        activeExperimentSection.hidden = true;

        updateButtons();

        return;
    }

    if (!response.ok) {
        throw new Error(
            await getErrorMessage(response)
        );
    }

    activeExperiment = await response.json();

    displayActiveExperiment(activeExperiment);
}


// VIS AKTIVT FORSØG
function displayActiveExperiment(experiment) { activeExperimentSection.hidden = false;

    setText(
        "activeExperimentId", `#${experiment.id}`
    );

    setText(
        "activeParticipantId",
        experiment.participantId
    );

    setText(
        "activeExperimentType",
        experiment.isLegitimateUser
            ? "Legitim bruger"
            : "Sessionsovertagelse"
    );

    setText(
        "measurementCount",
        experiment.measurementCount
    );

    setText(
        "experimentStartedAt",
        formatDate(experiment.startedAt)
    );

    setText(
        "takeoverAt",
        formatDate(experiment.takeoverAt)
    );

    setText(
        "detectionTime",
        formatSeconds(
            experiment.detectionTimeSeconds
        )
    );

    setText(
        "restrictionTime",
        formatSeconds(
            experiment.restrictionTimeSeconds
        )
    );

    // Viser forsøgets aktuelle fase
    if (experiment.isLegitimateUser) {
        setText(
            "experimentPhase",
            "Den legitime bruger skriver."
        );

    } else if (!experiment.takeoverAt) {
        setText(
            "experimentPhase",
            "Den legitime bruger skriver. " +
            "Afventer sessionsovertagelse."
        );

    } else {
        setText(
            "experimentPhase",
            "Sessionsovertagelsen er registreret. " +
            "Den uautoriserede bruger skriver."
        );
    }

    updateButtons();
}


// REGISTRER SESSIONSOVERTAGELSE

registerTakeoverButton.addEventListener(
    "click",
    async function () {

        if (!activeExperiment ||
            isBusy ||
            isRefreshing) {
            return;
        }

        const id = activeExperiment.id;

        isBusy = true;
        updateButtons();

        try {
            const response = await apiRequest(
                `${experimentUrl}/${id}/takeover`,
                "POST"
            );

            if (!response.ok) {
                throw new Error(
                    await getErrorMessage(response)
                );
            }

            activeExperiment = await response.json();

            displayActiveExperiment(activeExperiment);

            setStatus(
                activeExperimentStatus,
                "Sessionsovertagelsen er registreret.",
                "success"
            );

            await loadExperiments();

        } catch (error) {
            setStatus(
                activeExperimentStatus,
                error.message,
                "error"
            );
        } finally {
            isBusy = false;
            updateButtons();
        }
    }
);


// AFSLUT FORSØG

endExperimentButton.addEventListener(
    "click",
    async function () {

        if (!activeExperiment ||
            isBusy ||
            isRefreshing) {
            return;
        }

        const id = activeExperiment.id;

        isBusy = true;
        updateButtons();

        try {
            const response = await apiRequest(
                `${experimentUrl}/${id}/end`,
                "POST"
            );

            if (!response.ok) {
                throw new Error(
                    await getErrorMessage(response)
                );
            }

            activeExperiment = null;

            activeExperimentSection.hidden = true;

            setStatus(
                experimentStatus,
                "Forsøget er afsluttet og gemt.",
                "success"
            );

            await loadExperiments();

        } catch (error) {
            setStatus(
                activeExperimentStatus,
                error.message,
                "error"
            );
        } finally {
            isBusy = false;
            updateButtons();
        }
    }
);


// FORSØGETS STATUS OG RESULTAT

function getExperimentStatus(experiment) {
    if (experiment.isActive) {
        return createBadge("Aktivt", "active");
    }

    if (!experiment.endedAt) {
        return createBadge("Afbrudt", "aborted");
    }

    return createBadge("Afsluttet", "completed");
}

function getExperimentResult(experiment) {
    if (experiment.isActive) {
        return "I gang";
    }

    if (!experiment.endedAt) {
        return "Afbrudt";
    }

    const measurements =
        experiment.measurements ?? [];

    if (measurements.length === 0) {
        return "Ingen målinger";
    }

    // Forsøg med den legitime bruger
    if (experiment.isLegitimateUser) {

        const wasRestricted = measurements.some(
            measurement =>
                getSecurityState(
                    measurement.currentState
                ) === "Restricted"
        );

        const wasRejected = measurements.some(
            measurement => !measurement.isAccepted
        );

        if (wasRestricted) {
            return createBadge(
                "Fejlagtigt begrænset",
                "restricted"
            );
        }

        if (wasRejected) {
            return createBadge(
                "Biometrisk afvisning",
                "suspicious"
            );
        }

        return createBadge(
            "Accepteret",
            "accepted"
        );
    }

    // Forsøg med sessionsovertagelse
    if (!experiment.takeoverAt) {
        return "Ingen overtagelse";
    }

    const unauthorizedMeasurements =
        measurements.filter(
            measurement =>
                !measurement.isLegitimateUser
        );

    if (unauthorizedMeasurements.length === 0) {
        return "Ingen målinger efter overtagelse";
    }

    if (experiment.restrictedAt) {
        return createBadge(
            "Overtagelse begrænset",
            "restricted"
        );
    }

    if (experiment.detectedAt) {
        return createBadge(
            "Mistanke registreret",
            "suspicious"
        );
    }

    return createBadge(
        "Ikke detekteret",
        "neutral"
    );
}


// HENT TIDLIGERE FORSØG

async function loadExperiments() {
    const response = await apiRequest(
        experimentUrl
    );

    if (!response.ok) {
        throw new Error(
            await getErrorMessage(response)
        );
    }

    const experiments = await response.json();

    displayExperiments(experiments);
}


// VIS TIDLIGERE FORSØG

function displayExperiments(experiments) {
    experimentHistory.replaceChildren();

    if (experiments.length === 0) {
        showEmptyTable(
            experimentHistory,
            8,
            "Ingen forsøg registreret endnu."
        );

        return;
    }

    experiments.forEach(experiment => {

        const row = document.createElement("tr");

        row.appendChild(
            createCell(experiment.id)
        );

        row.appendChild(
            createCell(experiment.participantId)
        );

        row.appendChild(
            createCell(
                experiment.isLegitimateUser
                    ? "Legitim bruger"
                    : "Sessionsovertagelse"
            )
        );

        row.appendChild(
            createCell(
                formatDate(experiment.startedAt)
            )
        );

        row.appendChild(
            createCell(experiment.measurementCount)
        );

        row.appendChild(
            createCell(
                getExperimentStatus(experiment)
            )
        );

        row.appendChild(
            createCell(
                getExperimentResult(experiment)
            )
        );

        // Knap til forsøgets detaljer
        const detailsButton =
            document.createElement("button");

        detailsButton.type = "button";

        detailsButton.className =
            "button secondary";

        detailsButton.textContent = "Se detaljer";

        detailsButton.addEventListener(
            "click",
            () => loadExperimentDetails(experiment.id)
        );

        row.appendChild(
            createCell(detailsButton)
        );

        experimentHistory.appendChild(row);
    });
}


// HENT FORSØGSDETALJER

async function loadExperimentDetails(id) {
    if (isBusy || isRefreshing) {
        return;
    }

    isBusy = true;
    updateButtons();

    try {
        if (!(await checkSession())) {
            return;
        }

        const response = await apiRequest(
            `${experimentUrl}/${id}`
        );

        if (!response.ok) {
            throw new Error(
                await getErrorMessage(response)
            );
        }

        const experiment = await response.json();

        displayExperimentDetails(experiment);

    } catch (error) {
        setStatus(
            experimentStatus,
            error.message,
            "error"
        );
    } finally {
        isBusy = false;
        updateButtons();
    }
}


// OPRET STATISTIKKORT

function createStatistic(label, value) {
    const card = document.createElement("div");

    card.className = "statistic";

    const title = document.createElement("span");

    title.textContent = label;

    const result = document.createElement("strong");

    result.textContent = value ?? "-";

    card.appendChild(title);
    card.appendChild(result);

    return card;
}


// VIS FORSØGSDETALJER

function displayExperimentDetails(experiment) {
    experimentDetailsSection.hidden = false;

    experimentDetails.replaceChildren();

    const statistics = [
        ["Forsøgs-ID", `#${experiment.id}`],

        ["Testperson", experiment.participantId],

        [
            "Forsøgstype",
            experiment.isLegitimateUser
                ? "Legitim bruger"
                : "Sessionsovertagelse"
        ],

        [
            "Registrerede analyser",
            experiment.measurementCount
        ],

        [
            "Starttidspunkt",
            formatDate(experiment.startedAt)
        ],

        [
            "Overtagelsestidspunkt",
            formatDate(experiment.takeoverAt)
        ],

        [
            "Første mistanke",
            formatDate(experiment.detectedAt)
        ],

        [
            "Adgangsbegrænsning",
            formatDate(experiment.restrictedAt)
        ],

        [
            "Detektionstid",
            formatSeconds(
                experiment.detectionTimeSeconds
            )
        ],

        [
            "Adgangsbegrænsningstid",
            formatSeconds(
                experiment.restrictionTimeSeconds
            )
        ],

        [
            "Afslutningstidspunkt",
            formatDate(experiment.endedAt)
        ]
    ];

    statistics.forEach(([label, value]) => {

        experimentDetails.appendChild(
            createStatistic(label, value)
        );
    });

    displayMeasurements(
        experiment.measurements ?? []
    );

    experimentDetailsSection.scrollIntoView({
        behavior: "smooth"
    });
}


// VIS BIOMETRISKE MÅLINGER

function displayMeasurements(measurements) {
    measurementHistory.replaceChildren();

    if (measurements.length === 0) {
        showEmptyTable(
            measurementHistory,
            9,
            "Ingen målinger registreret."
        );

        return;
    }

    measurements.forEach(measurement => {

        const row = document.createElement("tr");

        const state = getSecurityState(
            measurement.currentState
        );

        const values = [
            measurement.id,

            formatDate(measurement.createdAt),

            measurement.isLegitimateUser
                ? "Legitim"
                : "Uautoriseret",

            `${formatNumber(
                measurement.averageDwellTime
            )} ms`,

            `${formatNumber(
                measurement.averageFlightTime
            )} ms`,

            formatNumber(measurement.distanceScore),

            formatNumber(measurement.threshold),

            createBadge(
                measurement.isAccepted
                    ? "Accepteret"
                    : "Afvist",

                measurement.isAccepted
                    ? "accepted"
                    : "rejected"
            ),

            createBadge(
                state,
                String(state).toLowerCase()
            )
        ];

        values.forEach(value => {

            row.appendChild(
                createCell(value)
            );
        });

        measurementHistory.appendChild(row);
    });
}


// LUK FORSØGSDETALJER

closeDetailsButton.addEventListener(
    "click",
    function () {
        experimentDetailsSection.hidden = true;
    }
);


// OPDATER FORSØGSMODULET

async function refreshModule() {
    // Forhindrer samtidige opdateringer
    if (isRefreshing || isBusy) {
        return;
    }

    isRefreshing = true;

    updateButtons();

    try {
        const validSession = await checkSession();

        if (!validSession) {
            return;
        }

        await loadActiveExperiment();

        await loadExperiments();

    } catch (error) {

        // Kontrollerer om sessionen er blevet begrænset
        const validSession = await checkSession();

        if (validSession) {
            setStatus(
                experimentStatus,
                "Kunne ikke opdatere forsøg: " +
                error.message,
                "error"
            );
        }

    } finally {
        isRefreshing = false;

        updateButtons();
    }
}

refreshExperimentsButton.addEventListener(
    "click",
    refreshModule
);


//  AUTOMATISK OPDATERING

// Opdaterer forsøgsmodulet hvert femte sekund
setInterval(refreshModule, 5000);

// Opdaterer ved tilbagevenden til fanen
window.addEventListener(
    "focus",
    refreshModule
);

// Indlæser forsøgsmodulet ved sidens start
refreshModule();