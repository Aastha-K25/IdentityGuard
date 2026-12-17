
// ==========================================
// 1. KONFIGURATION
// ==========================================

(() => {

    const apiUrl = "http://localhost:5062/api/Enrollment/1/free-text";

    const requiredSamples = 10;
    const requiredKeystrokes = 30;


    // ==========================================
    // 2. HTML-ELEMENTER
    // ==========================================

    const typingArea = document.getElementById("freeTypingArea");
    const typingStatus = document.getElementById("freeTypingStatus");

    const keystrokeCount = document.getElementById("freeKeystrokeCount");
    const dwellTime = document.getElementById("freeDwellTime");
    const flightTime = document.getElementById("freeFlightTime");

    const measurementProgress = document.getElementById("freeMeasurementProgress");
    const enrollmentProgress = document.getElementById("freeEnrollmentProgress");

    const sampleCount = document.getElementById("freeSampleCount");

    const resetButton = document.getElementById("freeResetButton");
    const createProfileButton = document.getElementById("freeCreateProfileButton");
    const newProfileButton = document.getElementById("freeNewProfileButton");

    const enrollmentStatus = document.getElementById("freeEnrollmentStatus");
    const profileResult = document.getElementById("freeProfileResult");


    // ==========================================
    // 3. VARIABLER
    // ==========================================

    // Indeholder tastetryk, som endnu ikke er afsluttet
    const activeKeys = new Map();

    // Indeholder tastetryk i det aktuelle skriveforsøg
    let recordedKeys = [];

    // Indeholder færdige skriveforsøg
    let savedSamples = [];

    let profileCreated = false;
    let isSubmitting = false;
    let isReplacing = false;


    // ==========================================
    // 4. REGISTRERING AF KEYDOWN
    // ==========================================

    typingArea.addEventListener("keydown", function (event) {

        if (profileCreated || isSubmitting ||
            savedSamples.length >= requiredSamples) {
            return;
        }

        // Ignorerer gentagne tastetryk og funktionstaster
        if (
            event.repeat ||
            event.isComposing ||
            event.key.length !== 1 ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey
        ) {
            return;
        }

        // Registrerer tidspunktet, hvor tasten trykkes ned
        const currentKey = {
            downTime: performance.now(),
            upTime: null
        };

        recordedKeys.push(currentKey);

        activeKeys.set(event.code, currentKey);
    });


    // ==========================================
    // 5. REGISTRERING AF KEYUP
    // ==========================================

    typingArea.addEventListener("keyup", function (event) {

        const currentKey = activeKeys.get(event.code);

        if (!currentKey) {
            return;
        }

        // Registrerer tidspunktet, hvor tasten slippes
        currentKey.upTime = performance.now();

        activeKeys.delete(event.code);

        // Kontrollerer, om et skriveforsøg er færdigt
        processMeasurements();

        updateProgress();
    });


    // ==========================================
    // 6. BEREGNING AF BIOMETRISKE MÅLINGER
    // ==========================================

    function extractMeasurements(keys) {

        const dwellTimes = [];
        const flightTimes = [];

        for (let i = 0; i < keys.length; i++) {

            // Dwell Time = KeyUp - KeyDown
            dwellTimes.push(
                keys[i].upTime - keys[i].downTime
            );

            if (i > 0) {

                // Flight Time = næste KeyDown - tidligere KeyUp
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


    // ==========================================
    // 7. AUTOMATISK OPRETTELSE AF SKRIVEFORSØG
    // ==========================================

    function processMeasurements() {

        while (
            recordedKeys.length >= requiredKeystrokes &&
            savedSamples.length < requiredSamples
        ) {

            // Udvælger de første 30 tastetryk
            const keys = recordedKeys.slice(
                0, requiredKeystrokes
            );

            // Afventer, at alle taster er sluppet
            if (keys.some(key => key.upTime === null)) {
                return;
            }

            // Fjerner de behandlede tastetryk
            recordedKeys.splice(0, requiredKeystrokes);

            const sample = extractMeasurements(keys);

            // Kontrollerer, at målingerne er gyldige
            const validSample =
                sample.dwellTimes.every(
                    value => Number.isFinite(value) && value > 0
                ) &&
                sample.flightTimes.every(
                    value => Number.isFinite(value)
                );

            if (!validSample) {

                typingStatus.textContent =
                    "Ugyldigt skriveforsøg. Fortsæt med at skrive.";

                continue;
            }

            // Gemmer skriveforsøget
            savedSamples.push(sample);

            // Viser gennemsnittet for det seneste skriveforsøg
            dwellTime.textContent =
                formatNumber(average(sample.dwellTimes)) + " ms";

            flightTime.textContent =
                formatNumber(average(sample.flightTimes)) + " ms";

            typingStatus.textContent =
                "Skriveforsøg " +
                savedSamples.length +
                " af 10 er gemt.";

            typingStatus.style.color = "#22c55e";
        }

        // Stopper registreringen efter 10 skriveforsøg
        if (savedSamples.length >= requiredSamples) {

            recordedKeys = [];
            activeKeys.clear();

            typingStatus.textContent =
                "Alle 10 skriveforsøg er registreret.";

            enrollmentStatus.textContent =
                "Du kan nu oprette din Free Text-referenceprofil.";

            enrollmentStatus.style.color = "#22c55e";
        }
    }


    // ==========================================
    // 8. HJÆLPEMETODER
    // ==========================================

    function average(values) {

        if (values.length === 0) {
            return 0;
        }

        return values.reduce(
            (total, value) => total + value, 0
        ) / values.length;
    }


    function formatNumber(value) {

        return Number(value).toLocaleString("da-DK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }


    // ==========================================
    // 9. OPDATERING AF PROGRESS BARS OG KNAPPER
    // ==========================================

    function updateProgress() {

        const completedKeys = Math.min(
            recordedKeys.filter(
                key => key.upTime !== null
            ).length,
            requiredKeystrokes
        );

        keystrokeCount.textContent =
            completedKeys + " / " + requiredKeystrokes;

        measurementProgress.value = completedKeys;

        sampleCount.textContent = savedSamples.length;

        enrollmentProgress.value = savedSamples.length;

        updateButtons();
    }


    function updateButtons() {

        createProfileButton.disabled =
            isSubmitting ||
            profileCreated ||
            savedSamples.length < requiredSamples;

        resetButton.disabled =
            isSubmitting || profileCreated;

        newProfileButton.disabled =
            isSubmitting || !profileCreated;

        typingArea.disabled =
            isSubmitting ||
            profileCreated ||
            savedSamples.length >= requiredSamples;
    }


    // ==========================================
    // 10. HÅNDTERING AF AFBRUDT SKRIVNING
   
    typingArea.addEventListener("blur", function () {

        // Fjerner ufuldstændige skriveforsøg
        recordedKeys = [];

        activeKeys.clear();

        updateProgress();
    });


    // Forhindrer indsættelse af kopieret tekst
    typingArea.addEventListener("paste", function (event) {

        event.preventDefault();

        typingStatus.textContent =
            "Teksten skal indtastes manuelt.";

        typingStatus.style.color = "#ef4444";
    });


    typingArea.addEventListener("drop", function (event) {

        event.preventDefault();
    });


    //  NULSTILLING AF REGISTRERING
   
    function resetEnrollment() {

        recordedKeys = [];

        activeKeys.clear();

        savedSamples = [];

        profileCreated = false;

        typingArea.value = "";

        typingStatus.textContent = "";

        enrollmentStatus.textContent = "";

        profileResult.innerHTML = "";

        dwellTime.textContent = "0 ms";

        flightTime.textContent = "0 ms";

        updateProgress();
    }


    resetButton.addEventListener("click", function () {

        resetEnrollment();
    });


    //  OPRETTELSE AF REFERENCEPROFIL
    
    createProfileButton.addEventListener("click", async function () {

        if (
            savedSamples.length !== requiredSamples ||
            isSubmitting ||
            profileCreated
        ) {
            return;
        }

        isSubmitting = true;

        updateButtons();

        enrollmentStatus.textContent =
            "Opretter Free Text-referenceprofil...";

        enrollmentStatus.style.color = "#38bdf8";

        try {

            // Sender kun tidsmålinger til API'et
            const response = await fetch(apiUrl, {

                method: "POST",

                credentials: "include",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify(savedSamples)
            });

            if (!response.ok) {

                throw new Error(
                    "API returnerede HTTP " + response.status
                );
            }

            const profile = await response.json();

            profileCreated = true;
            isReplacing = false;

            displayProfile(profile);

            enrollmentStatus.textContent =
                "Free Text-referenceprofilen er oprettet.";

            enrollmentStatus.style.color = "#22c55e";

            // Fjerner de midlertidige tidsmålinger
            savedSamples = [];

            typingArea.value = "";

            typingStatus.textContent = "";

            sampleCount.textContent = profile.sampleCount;

            enrollmentProgress.value = profile.sampleCount;

        } catch (error) {

            enrollmentStatus.textContent =
                "Profilen kunne ikke oprettes: " + error.message;

            enrollmentStatus.style.color = "#ef4444";

        } finally {

            isSubmitting = false;

            updateButtons();
        }
    });


    // VISNING AF REFERENCEPROFIL
 
    function displayProfile(profile) {

        profileResult.innerHTML = `
            <div class="reference-box">

                <h3>Din Free Text-referenceprofil</h3>

                <div class="statistics">

                    <div class="stat-card">
                        <h3>Gennemsnitlig Dwell Time</h3>
                        <p>
                            ${formatNumber(profile.averageDwellTime)} ms
                        </p>
                    </div>

                    <div class="stat-card">
                        <h3>Gennemsnitlig Flight Time</h3>
                        <p>
                            ${formatNumber(profile.averageFlightTime)} ms
                        </p>
                    </div>

                    <div class="stat-card">
                        <h3>Standardafvigelse – Dwell Time</h3>
                        <p>
                            ${formatNumber(profile.dwellTimeStandardDeviation)} ms
                        </p>
                    </div>

                    <div class="stat-card">
                        <h3>Standardafvigelse – Flight Time</h3>
                        <p>
                            ${formatNumber(profile.flightTimeStandardDeviation)} ms
                        </p>
                    </div>

                </div>

            </div>
        `;
    }


    // INDLÆSNING AF EKSISTERENDE PROFIL
    
    async function loadExistingProfile() {

        isSubmitting = true;

        updateButtons();

        try {

            const response = await fetch(apiUrl, {

                method: "GET",

                credentials: "include",

                cache: "no-store"
            });

            if (response.status === 404) {

                enrollmentStatus.textContent =
                    "Ingen Free Text-referenceprofil fundet.";

                enrollmentStatus.style.color = "#38bdf8";

                return;
            }

            if (!response.ok) {

                throw new Error(
                    "API returnerede HTTP " + response.status
                );
            }

            const profile = await response.json();

            profileCreated = true;

            displayProfile(profile);

            sampleCount.textContent = profile.sampleCount;

            enrollmentProgress.value = profile.sampleCount;

            enrollmentStatus.textContent =
                "Din gemte Free Text-referenceprofil er indlæst.";

            enrollmentStatus.style.color = "#22c55e";

        } catch (error) {

            enrollmentStatus.textContent =
                "Profilen kunne ikke indlæses: " + error.message;

            enrollmentStatus.style.color = "#ef4444";

        } finally {

            isSubmitting = false;

            updateButtons();
        }
    }


    //  REGISTRERING AF NY REFERENCEPROFIL
    
    newProfileButton.addEventListener("click", function () {

        const confirmed = confirm(
            "Vil du registrere en ny Free Text-referenceprofil?"
        );

        if (!confirmed) {
            return;
        }

        resetEnrollment();

        isReplacing = true;

        enrollmentStatus.textContent =
            "Den eksisterende profil beholdes, indtil en ny gemmes.";

        enrollmentStatus.style.color = "#38bdf8";
    });


    // INITIALISERING
   
    updateProgress();

    loadExistingProfile();

})();
