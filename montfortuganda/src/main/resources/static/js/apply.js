/* global Swal, window, flatpickr */

/**
 * @typedef {Object} Level
 * @property {number} levelId
 * @property {string} levelName
 */

/**
 * @typedef {Object} BranchLevel
 * @property {Level} level
 */

/**
 * @typedef {Object} AcademicTerm
 * @property {number} termId
 * @property {string} termCode
 * @property {string} termName
 * @property {number} displayOrder
 * @property {boolean} currentTerm
 * @property {string} status
 */

/**
 * @typedef {Object} AcademicYear
 * @property {number} academicYearId
 * @property {string} academicYearCode
 * @property {string} academicYearName
 * @property {boolean} currentYear
 * @property {'CURRENT'|'UPCOMING'} admissionYearType
 * @property {AcademicTerm[]} terms
 */

/**
 * @typedef {Object} Branch
 * @property {number} branchId
 * @property {string} branchName
 * @property {string} schoolCode
 * @property {BranchLevel[]} branchLevels
 * @property {AcademicYear[]} academicYears
 */

/**
 * @typedef {Object} SchoolClass
 * @property {number} classId
 * @property {string} classCode
 * @property {string} className
 * @property {number} levelId
 */

/** @type {Branch[]} */
let branchList = [];

/** @type {SchoolClass[]} */
let classList = [];
let classFetchSequence = 0;
let aLevelCombinationFetchSequence = 0;
let classResponseMetadata = {};

// Helper to safely trigger SweetAlert without ARIA focus-retention violations
function showAlert(title, text, icon) {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
    }

    if (typeof Swal !== 'undefined') {
        return Swal.fire(title, text, icon);
    } else {
        alert(title + "\n\n" + text);
        return Promise.resolve();
    }
}

document.addEventListener("DOMContentLoaded", () => {
    startJavascriptSlider();

    // ========================================================
    // ENTERPRISE CALENDAR INITIALIZATION
    // ========================================================
    const currentYear = new Date().getFullYear();

    // For Registration Date (Max allowed is today)
    const exactToday = new Date();
    exactToday.setHours(23, 59, 59, 999);

    // Date of Birth must be at least one year before the actual
    // application date (today), not based on the academic/calendar year.
    const applicationToday = new Date();
    const maxDobYear = applicationToday.getFullYear() - 1;
    const maxDobMonth = applicationToday.getMonth();
    const maxDobDay = Math.min(
        applicationToday.getDate(),
        new Date(maxDobYear, maxDobMonth + 1, 0).getDate()
    );
    const exactMaxDob = new Date(
        maxDobYear,
        maxDobMonth,
        maxDobDay,
        23,
        59,
        59,
        999
    );

    // 1. Date of Birth Picker
    createErpCalendar("input[name='dob']", {
        maxDate: exactMaxDob,      // Student must have completed one year by today
        minYear: currentYear - 25,
        maxYear: maxDobYear,       // Stops the DOB year dropdown at the one-year cutoff
        footerActions: ['today', 'clear', 'close']
    });

    // 2. Admission/Registration Date Picker
    createErpCalendar("input[name='dateOfRegistration']", {
        defaultDate: "today",      // Automatically fills in today! (Still fully editable)
        maxDate: exactToday,
        minYear: currentYear - 5,
        maxYear: currentYear,
        footerActions: ['today', 'clear', 'close']
    });

    // Classes are loaded only after a branch and academic year are selected.
    fetchBranches().catch(e => console.error("Initialization error:", e));

    document.getElementById("branchSelect").addEventListener("change", handleBranchChange);
    document.getElementById("academicYear").addEventListener("change", handleAcademicYearChange);
    document.getElementById("level").addEventListener("change", handleLevelChange);
    document.getElementById("classSelect").addEventListener("change", handleClassChange);
    document.getElementById("addSubjectBtn").addEventListener("click", addSubjectRow);
    document.getElementById("subjectsBody").addEventListener("click", handleTableClick);
    document.getElementById("subjectsBody").addEventListener("input", calculateSubjectTotal);
    document.getElementById("admission-form").addEventListener("submit", handleFormSubmit);

    // Final review confirmation: submission is available only after the
    // applicant explicitly confirms the reviewed application details.
    const applicationConfirmation = document.getElementById("application-confirmation");
    const submitButton = document.getElementById("btn-submit");
    if (applicationConfirmation && submitButton) {
        const syncSubmitConfirmation = () => {
            const confirmed = applicationConfirmation.checked;
            submitButton.disabled = !confirmed;
            submitButton.setAttribute("aria-disabled", String(!confirmed));
        };
        applicationConfirmation.addEventListener("change", syncSubmitConfirmation);
        syncSubmitConfirmation();
    }

    document.addEventListener("change", handleFileUploadUI);
    initialisePrimaryContactSelection();

    // Navigation is synchronous in this wizard. Do not show a fake loading
    // state: validate first, then display the requested step immediately.
    document.addEventListener("click", function(e) {
        const targetElement = e.target.closest('[data-step-target]');
        if (!targetElement) return;

        const stepNum = Number.parseInt(targetElement.getAttribute('data-step-target'), 10);
        if (!Number.isInteger(stepNum)) return;

        // Ignore repeat clicks only while a future async transition explicitly owns the button.
        if (targetElement.dataset.navigationBusy === "true") {
            e.preventDefault();
            return;
        }

        const moved = validateAndGoTo(stepNum);
        if (targetElement.tagName === "BUTTON") e.preventDefault();
        if (!moved) return;
    });
});
// ========================================================
// EXISTING UTILITIES AND VALIDATION
// ========================================================

// We create a master storage object to remember ALL selected files
const accumulatedDocs = new DataTransfer();

// --- NEW: Event Listener to handle clicking the Trash Can ---
document.addEventListener('click', function(e) {
    const removeBtn = e.target.closest('.btn-remove-file');
    if (removeBtn) {
        e.preventDefault();
        e.stopPropagation(); // Prevents the file dialog from opening when clicking trash

        const fileNameToRemove = removeBtn.getAttribute('data-filename');
        const dropzone = removeBtn.closest('.file-dropzone');
        const inputElement = dropzone.querySelector('input[type="file"]');

        if (inputElement && inputElement.multiple) {
            // Find and remove the specific file from our master list
            for (let i = 0; i < accumulatedDocs.files.length; i++) {
                if (accumulatedDocs.files[i].name === fileNameToRemove) {
                    accumulatedDocs.items.remove(i);
                    break;
                }
            }
            // Update the actual HTML input
            inputElement.files = accumulatedDocs.files;

            // Force the UI to refresh and show the updated list
            inputElement.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }
});

function handleFileUploadUI(e) {
    if (e.target.type === "file") {
        const dropzone = e.target.closest('.file-dropzone');
        const span = dropzone.querySelector('span');

        if (e.target.multiple) {
            const existingNames = Array.from(accumulatedDocs.files).map(f => f.name);
            for (let i = 0; i < e.target.files.length; i++) {
                if (!existingNames.includes(e.target.files[i].name)) {
                    accumulatedDocs.items.add(e.target.files[i]);
                }
            }
            e.target.files = accumulatedDocs.files;
        }

        const files = e.target.files;
        const oldPreview = dropzone.querySelector('.passport-preview, .file-list-preview');
        if (oldPreview) oldPreview.remove();

        if (files && files.length > 0) {
            span.textContent = files.length === 1 ? files[0].name : files.length + " files selected";
            span.classList.add("file-selected-text");

            if (e.target.id === "photoInput" && files[0].size > 51200) {
                showAlert('Warning', 'Photo is larger than 50KB. The system might reject it.', 'warning');
            }

            if (e.target.id === "photoInput" && files[0].type.startsWith("image/")) {
                const img = document.createElement("img");
                img.src = URL.createObjectURL(files[0]);
                img.className = "passport-preview";
                dropzone.appendChild(img);
            }
            // Multiple Files Preview List
            else if (files.length > 0) {
                const list = document.createElement("div");
                list.className = "file-list-preview";

                const ul = document.createElement("ul");

                for(let i=0; i<files.length; i++) {
                    const li = document.createElement("li");

                    // Create Icon
                    const icon = document.createElement("i");
                    icon.className = "bi bi-file-earmark-check text-success";

                    // Create Safe Text Node for Filename
                    const textNode = document.createTextNode(" " + files[i].name + " ");

                    // Create Delete Button
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "btn-remove-file";
                    btn.setAttribute("data-filename", files[i].name);

                    // Create Trash Icon
                    const trashIcon = document.createElement("i");
                    trashIcon.className = "bi bi-trash3";

                    // Assemble all pieces securely
                    btn.appendChild(trashIcon);
                    li.appendChild(icon);
                    li.appendChild(textNode);
                    li.appendChild(btn);

                    ul.appendChild(li);
                }

                list.appendChild(ul);
                dropzone.appendChild(list);
            }
        } else {
            span.textContent = "Choose a file or drag it here";
            span.classList.remove("file-selected-text");
        }
    }
}

function startJavascriptSlider() {
    const slides = document.querySelectorAll('#montfort-portal-wrapper img.slide');
    if (slides.length === 0) return;
    let currentSlide = 0;
    setInterval(() => {
        slides[currentSlide].classList.remove('active-slide');
        currentSlide = (currentSlide + 1) % slides.length;
        slides[currentSlide].classList.add('active-slide');
    }, 6000);
}

function initialisePrimaryContactSelection() {
    const choices = document.querySelectorAll("input[name='primaryContactType']");
    choices.forEach(choice => choice.addEventListener("change", updatePrimaryContactSelection));
    updatePrimaryContactSelection();
}

function updatePrimaryContactSelection() {
    const selected = document.querySelector("input[name='primaryContactType']:checked");
    const contactType = selected ? selected.value : "";
    const otherSection = document.getElementById("otherPrimaryContactSection");
    const isOther = contactType === "OTHER";

    if (otherSection) otherSection.classList.toggle("hidden-element", !isOther);

    const isFather = contactType === "FATHER";
    const isMother = contactType === "MOTHER";

    setRequired("fatherContact_display", isFather);
    setRequired("motherContact_display", isMother);
    setRequiredByName("guardianName", isOther);
    setRequired("guardianContact_display", isOther);
    setRequiredByName("guardianRelation", isOther);

    // Keep required indicators synchronized with the selected primary contact.
    toggleRequiredMark("fatherContactRequiredMark", isFather);
    toggleRequiredMark("motherContactRequiredMark", isMother);
    toggleRequiredMark("guardianNameRequiredMark", isOther);
    toggleRequiredMark("guardianContactRequiredMark", isOther);
    toggleRequiredMark("guardianRelationRequiredMark", isOther);

    if (!isOther) clearGuardianFields();
}


function toggleRequiredMark(id, visible) {
    const mark = document.getElementById(id);
    if (mark) mark.classList.toggle("hidden-element", !visible);
}

function setRequired(id, required) {
    const input = document.getElementById(id);
    if (input) input.required = required;
}

function setRequiredByName(name, required) {
    const input = document.querySelector(`[name='${name}']`);
    if (input) input.required = required;
}

function clearGuardianFields() {
    document.querySelectorAll("#otherPrimaryContactSection input, #otherPrimaryContactSection select").forEach(input => {
        if (input.tagName === "SELECT") input.selectedIndex = 0;
        else input.value = "";
        input.classList.remove("error-border");
    });
}

function getPrimaryContactType() {
    const selected = document.querySelector("input[name='primaryContactType']:checked");
    return selected ? selected.value : "";
}

// VALIDATION ENGINE
function validateAndGoTo(targetStepNumber) {
    const activeStepDiv = document.querySelector(".form-step.active-step");
    if (!activeStepDiv) { goToStep(targetStepNumber); return true; }
    const currentStep = parseInt(activeStepDiv.id.replace("step-", ""));
    if (targetStepNumber < currentStep) {
        goToStep(targetStepNumber);
        return true;
    }
    const requiredInputs = activeStepDiv.querySelectorAll("input[required], select[required]");
    let isValid = true;
    let firstInvalid = null;
    // Remove red borders automatically as user types
    requiredInputs.forEach(input => {
        input.addEventListener("input", function() {
            this.classList.remove("error-border");
        }, { once: true });
        input.addEventListener("change", function() {
            this.classList.remove("error-border");
        }, { once: true });
    });
    requiredInputs.forEach(input => {
        if (input.checkValidity && !input.checkValidity()) {
            isValid = false;
            if (!firstInvalid) firstInvalid = input;
            input.classList.add("error-border");
        } else {
            input.classList.remove("error-border");
        }
    });
    // Step 4: the selected parent supplies the primary contact details;
    // a separate guardian is required only when "Other" is selected.
    if (currentStep === 4) {
        const contactType = getPrimaryContactType();
        if (!contactType) {
            const choice = document.querySelector("input[name='primaryContactType']");
            isValid = false;
            if (choice) {
                choice.classList.add("error-border");
                if (!firstInvalid) firstInvalid = choice;
            }
        }
    }
    if (!isValid) {
        showAlert('Missing Fields', 'Please fill in all required fields marked in red.', 'warning')
            .then(() => { if (firstInvalid && firstInvalid.focus) firstInvalid.focus(); });
        return false;
    }
    if (targetStepNumber > currentStep + 1) {
        validateAndGoTo(currentStep + 1);
        if (document.querySelector(".form-step.active-step").id !== "step-" + (currentStep + 1)) return false;
    }
    goToStep(targetStepNumber);
    return true;
}

function goToStep(targetStepNumber) {
    document.querySelectorAll("#montfort-portal-wrapper .form-step").forEach(step => {
        step.classList.add("hidden-element");
        step.classList.remove("active-step");
    });

    if (targetStepNumber === 6) buildReviewSummary();

    const targetStep = document.getElementById("step-" + targetStepNumber);
    if (targetStep) {
        targetStep.classList.remove("hidden-element");
        targetStep.classList.add("active-step");
    }

    if (targetStepNumber <= 6) {
        document.querySelectorAll("#wizard-stepper .stepper-item").forEach((item, index) => {
            let stepNum = index + 1;
            item.classList.remove("active", "completed");
            const counter = item.querySelector(".step-counter");
            counter.textContent = '';
            if (stepNum < targetStepNumber) {
                item.classList.add("completed");
                const icon = document.createElement("i");
                icon.className = "bi bi-check2";
                counter.appendChild(icon);
            } else if (stepNum === targetStepNumber) {
                item.classList.add("active");
                counter.textContent = String(stepNum);
            } else {
                counter.textContent = String(stepNum);
            }
        });
    }
    document.querySelector("#montfort-portal-wrapper .form-document-card").scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function buildReviewSummary() {
    const container = document.getElementById("review-summary-container");
    container.textContent = '';
    const form = document.getElementById("admission-form");

    const getVal = (name) => {
        const el = form.querySelector(`input[name="${name}"], select[name="${name}"], textarea[name="${name}"]`);
        return el ? el.value : '';
    };
    const getRadio = (name) => {
        const el = form.querySelector(`input[name="${name}"]:checked`);
        return el ? el.value : 'Not Selected';
    };
    const getSelectText = (id) => {
        const el = document.getElementById(id);
        return (el && el.selectedIndex > 0) ? el.options[el.selectedIndex].text : 'Not Selected';
    };

    let fullAddress = [];
    if(getVal('addressHouse')) fullAddress.push(getVal('addressHouse'));
    if(getVal('addressStreet')) fullAddress.push(getVal('addressStreet'));
    if(getVal('addressVillage')) fullAddress.push(getVal('addressVillage'));
    if(getVal('addressDistrict')) fullAddress.push(getVal('addressDistrict'));
    if(getVal('addressState')) fullAddress.push(getVal('addressState'));
    if(getVal('addressCountry')) fullAddress.push(getVal('addressCountry'));
    let addressString = fullAddress.join(', ');
    if(getVal('addressPostal')) addressString += ` (P.O. Box: ${getVal('addressPostal')})`;

    const appendSectionBreak = (title) => {
        const div = document.createElement("div");
        div.classList.add("review-section-break");
        div.textContent = title;
        container.appendChild(div);
    };

    const appendItem = (label, value, fullWidth = false) => {
        const div = document.createElement("div");
        div.classList.add("review-item");
        if (fullWidth) div.classList.add("full-width-grid");
        const strong = document.createElement("strong");
        strong.textContent = label;
        const span = document.createElement("span");
        span.textContent = value || 'Not provided';
        div.appendChild(strong);
        div.appendChild(span);
        container.appendChild(div);
    };

    const displayValue = value => String(value || '').trim() || 'Not provided';
    const formatDate = value => value
        ? (window.erpDate ? window.erpDate.formatDate(value, 'N/A') : value)
        : 'Not provided';
    const getFileNames = name => {
        const input = form.querySelector(`input[name="${name}"]`);
        return input && input.files && input.files.length
            ? Array.from(input.files).map(file => file.name).join(', ')
            : 'Not provided';
    };
    const hasField = name => Boolean(form.querySelector(`[name="${name}"]`));
    const appendPerson = (prefix, title) => {
        appendSectionBreak(title);
        appendItem('Full Name', getVal(`${prefix}Name`));
        appendItem('Contact', getVal(`${prefix}Contact`));
        appendItem('Email', getVal(`${prefix}Email`));
        appendItem('Occupation', getVal(`${prefix}Occupation`));
        appendItem('Education', getVal(`${prefix}Education`));
        appendItem('Age', getVal(`${prefix}Age`));
    };

    appendSectionBreak('Enrollment Details');
    appendItem('School Branch', getSelectText('branchSelect'));
    appendItem('Education Level', getSelectText('level'));
    appendItem('Applying For Class', getSelectText('classSelect'));
    appendItem('Admission Year', getSelectText('academicYear'));
    appendItem('Admission Term', getSelectText('joiningTerm'));
    appendItem('Registration Date', formatDate(getVal('dateOfRegistration')));

    appendSectionBreak('Student Details');
    appendItem('First Name', getVal('studentName'));
    appendItem('Middle Name', getVal('middleName'));
    appendItem('Surname', getVal('studentSurname'));
    appendItem('Gender', getRadio('gender'));
    appendItem('Date of Birth', formatDate(getVal('dob')));
    appendItem('Nationality', getVal('nationality'));

    appendSectionBreak('Residential Address');
    appendItem('House / Plot No.', getVal('addressHouse'));
    appendItem('Street / Zone', getVal('addressStreet'));
    appendItem('Village / Town', getVal('addressVillage'));
    appendItem('District', getVal('addressDistrict'));
    appendItem('Region', getVal('addressState'));
    appendItem('P.O. Box', getVal('addressPostal'));
    appendItem('Complete Address', addressString || 'Not provided', true);

    appendPerson('father', "Father's Details");
    appendPerson('mother', "Mother's Details");

    const primaryContactType = getPrimaryContactType();
    const primaryContactLabel = primaryContactType
        ? primaryContactType.charAt(0) + primaryContactType.slice(1).toLowerCase()
        : 'Not provided';
    const primaryPrefix = primaryContactType === 'FATHER'
        ? 'father'
        : primaryContactType === 'MOTHER'
            ? 'mother'
            : 'guardian';
    appendSectionBreak('Primary Contact');
    appendItem('Selected Contact', primaryContactLabel);
    appendItem('Primary Mobile', getVal(`${primaryPrefix}Contact`));
    appendItem('Primary Email', getVal(`${primaryPrefix}Email`));

    if (primaryContactType === 'OTHER') {
        appendSectionBreak('Other Primary Contact / Guardian');
        appendItem('Full Name', getVal('guardianName'));
        appendItem('Contact', getVal('guardianContact'));
        appendItem('Email', getVal('guardianEmail'));
        appendItem('Relationship', getVal('guardianRelation'));
        appendItem('Occupation', getVal('guardianOccupation'));
        appendItem('Education', getVal('guardianEducation'));
        appendItem('Age', getVal('guardianAge'));
        appendItem('Location / Address', getVal('guardianLocation'));
    }

    appendSectionBreak('Academic Details');
    appendItem('Former School Name', getVal('formerSchool'));
    appendItem('Former School Code', getVal('formerSchoolCode'));
    appendItem('Former School LIN', getVal('formerSchoolLin'));
    if (hasField('pleRef')) {
        appendItem('PLE Index Number', getVal('pleRef'));
        appendItem('PLE Aggregate Score', getVal('pleScore'));
    }
    if (hasField('uceRef')) {
        appendItem('UCE Index Number', getVal('uceRef'));
        appendItem('UCE Aggregate Score', getVal('uceScore'));
    }

    const reviewSubjectMarks = collectSubjectMarks();
    const subjectSummary = reviewSubjectMarks.length
        ? reviewSubjectMarks.map(mark => `${mark.subject || 'Subject'}: ${mark.marks || '—'}${mark.grade ? ` (${mark.grade})` : ''}`).join(' | ')
        : 'Not provided';
    appendItem('Subject Marks', subjectSummary, true);

    appendSectionBreak('Documents & Additional Information');
    appendItem('Academic Results / Legal Documents', getFileNames('prevMarks'), true);
    appendItem('Passport Photo', getFileNames('photo'));
    appendItem('Medical / Additional Information', displayValue(getVal('moreInfo')), true);
}

function setupDefaultOption(selectElem, text="Select...") {
    selectElem.options.length = 0;
    const defaultOpt = document.createElement("option");
    defaultOpt.value = ""; defaultOpt.disabled = true; defaultOpt.selected = true; defaultOpt.textContent = text;
    selectElem.appendChild(defaultOpt);
}

// API FETCH CALLS
async function fetchBranches() {
    const branchSelect = document.getElementById("branchSelect");
    const levelSelect = document.getElementById("level");
    const classSelect = document.getElementById("classSelect");
    branchSelect.disabled = true;
    branchSelect.setAttribute("aria-busy", "true");
    setupDefaultOption(branchSelect, "Loading branches…");
    levelSelect.disabled = true;
    classSelect.disabled = true;
    setupDefaultOption(levelSelect, "Select Branch First");
    setupDefaultOption(classSelect, "Select Level First");

    try {
        const response = await fetch("/api/public/branches", {
            headers: { "Accept": "application/json" },
            cache: "no-store"
        });
        const result = await response.json();
        if (!response.ok || !result.success || !Array.isArray(result.data)) {
            throw new Error(result.message || "Unable to load school branches.");
        }

        branchList = result.data;
        if (branchList.length === 0) {
            setupDefaultOption(branchSelect, "No branches available");
            return;
        }

        setupDefaultOption(branchSelect, "Select Branch");
        branchList.forEach(branch => {
            const opt = document.createElement("option");
            opt.value = String(branch.branchId);
            const codeStr = branch.schoolCode ? `(${branch.schoolCode})` : '';
            const locationStr = branch.branchLocation ? `, ${branch.branchLocation}` : '';
            opt.textContent = `${codeStr}${branch.branchName}${locationStr}`;
            branchSelect.appendChild(opt);
        });
        branchSelect.disabled = false;
    } catch (error) {
        branchList = [];
        setupDefaultOption(branchSelect, "Branches unavailable — retry");
        branchSelect.disabled = true;
        showAlert("Unable to Load Branches", error.message || "Please refresh and try again.", "warning");
        throw error;
    } finally {
        branchSelect.removeAttribute("aria-busy");
    }
}

async function fetchClasses(branchId, academicYearId, levelId = null) {
    const requestSequence = ++classFetchSequence;
    classList = [];
    const classSelect = document.getElementById("classSelect");
    const hasLevel = Number.isInteger(Number(levelId)) && Number(levelId) > 0;
    classSelect.disabled = true;
    classSelect.setAttribute("aria-busy", "true");
    setupDefaultOption(classSelect, hasLevel ? "Loading classes…" : "Select Level First");

    if (!Number.isInteger(Number(branchId)) || Number(branchId) <= 0
            || !Number.isInteger(Number(academicYearId)) || Number(academicYearId) <= 0) {
        classSelect.removeAttribute("aria-busy");
        classSelect.disabled = true;
        return;
    }

    const params = new URLSearchParams({
        branchId: String(branchId),
        academicYearId: String(academicYearId)
    });
    if (hasLevel) params.set("levelId", String(levelId));

    try {
        const response = await fetch(`/api/public/admission-classes?${params.toString()}`, {
            headers: { "Accept": "application/json" },
            cache: "no-store"
        });
        const result = await response.json();
        if (requestSequence !== classFetchSequence) return;
        if (!response.ok || !result.success) {
            throw new Error(result.message || "Unable to load classes for the selected academic year.");
        }

        const uniqueById = new Map();
        (Array.isArray(result.data) ? result.data : []).forEach(item => {
            const id = Number(item && item.classId);
            if (Number.isInteger(id) && id > 0 && !uniqueById.has(id)) uniqueById.set(id, item);
        });
        classList = Array.from(uniqueById.values());
        classResponseMetadata = result.data && !Array.isArray(result.data) && typeof result.data === "object"
            ? result.data : result;
        syncSchoolDayTypeField();

        if (!hasLevel) {
            // This request preloads response metadata only. Do not expose all classes
            // before the user selects a level.
            setupDefaultOption(classSelect, "Select Level First");
            classSelect.disabled = true;
            return;
        }

        setupDefaultOption(classSelect, classList.length ? "Select Class" : "No classes available");
        classList.forEach(item => classSelect.appendChild(new Option(
            `[${item.classCode}] ${item.className}`, String(item.classId)
        )));
        classSelect.disabled = classList.length === 0;
    } catch (error) {
        if (requestSequence !== classFetchSequence) return;
        classList = [];
        setupDefaultOption(classSelect, "Classes unavailable — retry selection");
        classSelect.disabled = true;
        throw error;
    } finally {
        if (requestSequence === classFetchSequence) classSelect.removeAttribute("aria-busy");
    }
}

// School Day Type is shown only for Nursery. Its selectable options are
// rendered exclusively from the backend response for the selected class.
function syncSchoolDayTypeField() {
    const levelSelect = document.getElementById("level");
    const group = document.getElementById("schoolDayTypeGroup");
    const optionsContainer = document.getElementById("schoolDayTypeOptions");
    const valueInput = document.getElementById("schoolDayType");
    if (!levelSelect || !group || !optionsContainer || !valueInput) return;

    const selectedLevel = String(levelSelect.value || "").trim().toUpperCase();
    const isNursery = selectedLevel === "NURSERY";
    if (!isNursery) {
        group.hidden = true;
        group.classList.add("hidden-element");
        valueInput.value = "FULL_DAY";
        valueInput.disabled = true;
        optionsContainer.replaceChildren();
        return;
    }

    const classSelect = document.getElementById("classSelect");
    const selectedClassId = Number(classSelect && classSelect.value);
    if (!classSelect || !classSelect.value || !Number.isInteger(selectedClassId) || selectedClassId <= 0) {
        group.hidden = true;
        group.classList.add("hidden-element");
        valueInput.value = "FULL_DAY";
        valueInput.disabled = true;
        optionsContainer.replaceChildren();
        return;
    }

    group.hidden = false;
    group.classList.remove("hidden-element");
    const selectedClass = classList.find(item => Number(item.classId) === selectedClassId);
    const optionSource = selectedClass || classResponseMetadata;
    const options = Array.isArray(optionSource.schoolDayTypeOptions)
        ? optionSource.schoolDayTypeOptions
        : Array.isArray(classResponseMetadata.schoolDayTypeOptions)
            ? classResponseMetadata.schoolDayTypeOptions
            : [];
    const defaultValue = String(optionSource.defaultSchoolDayType || classResponseMetadata.defaultSchoolDayType || "FULL_DAY");
    const currentValue = valueInput.value || defaultValue;
    optionsContainer.replaceChildren();

    if (!options.length) {
        const note = document.createElement("span");
        note.className = "school-day-type-message";
        note.textContent = "School day options are temporarily unavailable. Please try selecting the class again.";
        optionsContainer.appendChild(note);
        valueInput.value = "FULL_DAY";
        valueInput.disabled = true;
        return;
    }

    const allowed = options.filter(option => option && option.value != null && option.label != null);
    allowed.forEach((option, index) => {
        const value = String(option.value);
        const label = document.createElement("label");
        label.className = "school-day-type-option";
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "schoolDayTypeChoice";
        radio.value = value;
        radio.checked = value === currentValue || (!allowed.some(item => String(item.value) === currentValue) && value === defaultValue);
        radio.addEventListener("change", () => {
            if (radio.checked) valueInput.value = radio.value;
        });
        const text = document.createElement("span");
        text.textContent = String(option.label);
        label.append(radio, text);
        optionsContainer.appendChild(label);
    });
    const checked = optionsContainer.querySelector('input[type="radio"]:checked');
    valueInput.value = checked ? checked.value : defaultValue;
    valueInput.disabled = false;
}

// A-Level combinations are applicable only to S5 and S6.
// The public endpoint returns a direct JSON array of active branch combinations.
function resetALevelCombinationField(message = "Select S5/S6 class first") {
    const group = document.getElementById("aLevelCombinationGroup");
    const select = document.getElementById("aLevelCombinationSelect");
    const note = document.getElementById("aLevelCombinationMessage");
    if (!group || !select) return;

    aLevelCombinationFetchSequence++;
    group.classList.add("hidden-element");
    group.hidden = true;
    select.required = false;
    select.disabled = true;
    select.value = "";
    setupDefaultOption(select, message);
    if (note) note.textContent = "";
    select.classList.remove("error-border");
}

async function loadALevelCombinations(branchId) {
    const group = document.getElementById("aLevelCombinationGroup");
    const select = document.getElementById("aLevelCombinationSelect");
    const note = document.getElementById("aLevelCombinationMessage");
    if (!group || !select) return;

    const requestSequence = ++aLevelCombinationFetchSequence;
    group.hidden = false;
    group.classList.remove("hidden-element");
    select.required = true;
    select.disabled = false;
    setupDefaultOption(select, "Loading combinations...");
    if (note) note.textContent = "Choose the subject combination applicable to the student.";

    const validBranchId = Number(branchId);
    if (!Number.isInteger(validBranchId) || validBranchId <= 0) {
        setupDefaultOption(select, "Select school branch first");
        select.disabled = true;
        return;
    }

    try {
        const response = await fetch(`/api/public/a-level-combinations?branchId=${encodeURIComponent(validBranchId)}`, {
            headers: { "Accept": "application/json" },
            cache: "no-store"
        });
        if (!response.ok) throw new Error("Unable to load A-Level combinations.");
        const result = await response.json();
        if (requestSequence !== aLevelCombinationFetchSequence) return;
        if (!Array.isArray(result)) throw new Error("Unexpected A-Level combination response.");

        const combinations = result.filter(item => item
            && Number.isInteger(Number(item.combinationId))
            && Number(item.combinationId) > 0
            && item.active !== false);

        setupDefaultOption(select, combinations.length
            ? "Select A-Level Combination"
            : "No combinations available");

        combinations.forEach(item => {
            // Show the configured course/combination name followed by its
            // complete subject names. General Paper is intentionally not
            // treated as the subsidiary subject.
            const combinationTitle = String(item.combinationName || item.combinationCode
                || `Combination ${item.combinationId}`).trim();

            const principalSubjects = [
                item.principalSubject1Name,
                item.principalSubject2Name,
                item.principalSubject3Name
            ].map(value => String(value || "").trim()).filter(Boolean);

            const subsidiarySubject = String(item.subsidiarySubjectName || "").trim();
            const subjectDetails = [];
            if (principalSubjects.length) {
                subjectDetails.push(principalSubjects.join(", "));
            }
            if (subsidiarySubject) {
                subjectDetails.push(`Subsidiary: ${subsidiarySubject}`);
            }

            const label = subjectDetails.length
                ? `${combinationTitle} (${subjectDetails.join(" | ")})`
                : combinationTitle;

            select.appendChild(new Option(label, String(item.combinationId)));
        });

        select.disabled = false;
        if (note) {
            note.textContent = combinations.length
                ? "Select one active combination."
                : "No active A-Level combinations are configured for this school yet. Please contact the school office.";
        }
    } catch (error) {
        if (requestSequence !== aLevelCombinationFetchSequence) return;
        console.error("Unable to load A-Level combinations:", error);
        setupDefaultOption(select, "Combinations unavailable — retry class selection");
        select.disabled = false;
        if (note) note.textContent = "Unable to retrieve combinations. Please change the class and select S5/S6 again, or contact the school office.";
    }
}

function isALevelApplicationClass(selectedClass) {
    const code = String(selectedClass && selectedClass.classCode || "").trim().toUpperCase();
    const name = String(selectedClass && selectedClass.className || "").trim().toUpperCase();
    return ["S5", "S6", "SENIOR 5", "SENIOR FIVE", "SENIOR 6", "SENIOR SIX"].includes(code)
        || ["S5", "S6", "SENIOR 5", "SENIOR FIVE", "SENIOR 6", "SENIOR SIX"].includes(name);
}

function syncALevelCombinationField(selectedClass) {
    if (isALevelApplicationClass(selectedClass)) {
        const branchId = Number(document.getElementById("branchSelect").value);
        void loadALevelCombinations(branchId);
    } else {
        resetALevelCombinationField();
    }
}

// DYNAMIC CASCADING LOGIC
function handleBranchChange() {
    const selectedId = parseInt(this.value, 10);
    const branch = branchList.find(
        b => Number(b.branchId) === selectedId
    );

    const levelSelect = document.getElementById("level");
    const classSelect = document.getElementById("classSelect");
    const academicYearSelect = document.getElementById("academicYear");
    const joiningTermSelect = document.getElementById("joiningTerm");

    levelSelect.disabled = true;
    classSelect.disabled = true;
    setupDefaultOption(levelSelect, branch ? "Select Level" : "Select Branch First");
    setupDefaultOption(classSelect, "Select Level First");
    classList = [];
    resetALevelCombinationField();
    syncSchoolDayTypeField();
    setupDefaultOption(
        academicYearSelect,
        "Select Admission Year"
    );
    setupDefaultOption(
        joiningTermSelect,
        "Select Admission Year First"
    );

    academicYearSelect.disabled = true;
    joiningTermSelect.disabled = true;

    document.getElementById("dynamic-exam-container").textContent = '';
    document.getElementById("dynamic-subjects-container").classList.add("hidden-element");

    const hiddenCode = document.getElementById("hiddenClassCode");
    const hiddenApplied = document.getElementById("hiddenAppliedClass");

    if (hiddenCode) hiddenCode.value = "";
    if (hiddenApplied) hiddenApplied.value = "";

    if (branch && Array.isArray(branch.branchLevels)) {
        branch.branchLevels.forEach(bl => {
            const lvl = bl.level;

            if (lvl && lvl.levelName) {
                levelSelect.appendChild(
                    new Option(
                        lvl.levelName,
                        lvl.levelName
                    )
                );
            }
        });
        levelSelect.disabled = levelSelect.options.length <= 1;
    }

    populateAcademicYears(
        academicYearSelect,
        joiningTermSelect,
        branch
    );
}

function populateAcademicYears(
    academicYearSelect,
    joiningTermSelect,
    branch
) {
    const academicYears =
        branch && Array.isArray(branch.academicYears)
            ? branch.academicYears
            : [];

    setupDefaultOption(
        academicYearSelect,
        academicYears.length > 0
            ? "Select Admission Year"
            : "No Admission-Open Year"
    );

    setupDefaultOption(
        joiningTermSelect,
        "Select Admission Year First"
    );

    academicYearSelect.disabled = true;
    joiningTermSelect.disabled = true;

    if (academicYears.length === 0) {
        return;
    }

    let preferredAcademicYearId = null;
    let availableYearCount = 0;

    academicYears.forEach(academicYear => {
        const academicYearId =
            Number(academicYear.academicYearId);

        if (!Number.isInteger(academicYearId)
                || academicYearId <= 0) {
            return;
        }

        const code =
            academicYear.academicYearCode
            || String(academicYearId);

        const suffix =
            academicYear.admissionYearType === "CURRENT"
                ? " (Current)"
                : academicYear.admissionYearType === "UPCOMING"
                    ? " (Upcoming)"
                    : "";

        const option =
            new Option(
                `${code}${suffix}`,
                String(academicYearId)
            );

        academicYearSelect.appendChild(option);
        availableYearCount++;

        if (academicYear.admissionYearType === "CURRENT"
                && preferredAcademicYearId === null) {
            preferredAcademicYearId =
                academicYearId;
        }
    });

    if (availableYearCount === 0) {
        setupDefaultOption(
            academicYearSelect,
            "No Admission-Open Year"
        );
        return;
    }

    if (preferredAcademicYearId === null) {
        preferredAcademicYearId =
            Number(
                academicYearSelect.options[1].value
            );
    }

    academicYearSelect.value =
        String(preferredAcademicYearId);

    /*
     * One admission-open year is selected and locked. When the school opens
     * both the current and an upcoming year, the dropdown becomes editable.
     */
    academicYearSelect.disabled =
        availableYearCount === 1;

    populateTermsForAcademicYear(
        joiningTermSelect,
        branch,
        preferredAcademicYearId
    );

    void fetchClasses(Number(branch.branchId), preferredAcademicYearId)
        .catch(error => console.error("Unable to load admission classes:", error));
}

function handleAcademicYearChange() {
    const branch = getSelectedBranch();
    const academicYearId = Number(this.value);
    const selectedLevelName = String(document.getElementById("level").value || "");
    const branchLevel = branch && Array.isArray(branch.branchLevels)
        ? branch.branchLevels.find(item => item.level
            && String(item.level.levelName || "").trim().toUpperCase() === selectedLevelName.trim().toUpperCase())
        : null;
    const levelId = branchLevel && branchLevel.level ? Number(branchLevel.level.levelId) : null;

    populateTermsForAcademicYear(
        document.getElementById("joiningTerm"),
        branch,
        academicYearId
    );

    // If the user already chose a level, reload that level's classes for the
    // newly selected academic year. Otherwise this request only refreshes metadata.
    void fetchClasses(branch ? Number(branch.branchId) : null, academicYearId, levelId)
        .catch(error => {
            console.error("Unable to load classes for the selected academic year:", error);
            showAlert("Unable to Load Classes", error.message || "Please try again.", "warning");
        });
}

function populateTermsForAcademicYear(
    joiningTermSelect,
    branch,
    academicYearId
) {
    setupDefaultOption(
        joiningTermSelect,
        "Select Admission Term"
    );

    joiningTermSelect.disabled = true;

    if (!branch
            || !Number.isInteger(academicYearId)
            || academicYearId <= 0) {
        return;
    }

    const academicYear =
        Array.isArray(branch.academicYears)
            ? branch.academicYears.find(
                year =>
                    Number(year.academicYearId)
                    === academicYearId
            )
            : null;

    const terms =
        academicYear
        && Array.isArray(academicYear.terms)
            ? academicYear.terms
            : [];

    let preferredTermId = null;
    let availableTermCount = 0;

    terms.forEach(term => {
        const termId = Number(term.termId);

        if (!Number.isInteger(termId)
                || termId <= 0) {
            return;
        }

        const code =
            term.termCode
            || String(termId);

        const name =
            term.termName;

        const termLabel =
            name && name !== code
                ? name
                : code;

        const suffix =
            term.currentTerm === true
                ? " (Current)"
                : " (Upcoming)";

        const option =
            new Option(
                `${termLabel}${suffix}`,
                String(termId)
            );

        joiningTermSelect.appendChild(option);
        availableTermCount++;

        if (term.currentTerm === true
                && preferredTermId === null) {
            preferredTermId = termId;
        }
    });

    if (availableTermCount === 0) {
        setupDefaultOption(
            joiningTermSelect,
            "No Active Admission Term"
        );
        return;
    }

    if (preferredTermId === null) {
        preferredTermId =
            Number(
                joiningTermSelect.options[1].value
            );
    }

    joiningTermSelect.value =
        String(preferredTermId);

    joiningTermSelect.disabled =
        availableTermCount === 1;
}

function getSelectedBranch() {
    const branchId =
        Number(
            document.getElementById("branchSelect").value
        );

    if (!Number.isInteger(branchId)
            || branchId <= 0) {
        return null;
    }

    return branchList.find(
        branch =>
            Number(branch.branchId) === branchId
    ) || null;
}

function handleLevelChange() {
    const classSelect = document.getElementById("classSelect");
    setupDefaultOption(classSelect, "Select Class");
    classList = [];
    resetALevelCombinationField();
    syncSchoolDayTypeField();
    document.getElementById("dynamic-exam-container").textContent = '';
    document.getElementById("dynamic-subjects-container").classList.add("hidden-element");

    const hiddenCode = document.getElementById("hiddenClassCode");
    const hiddenApplied = document.getElementById("hiddenAppliedClass");
    if (hiddenCode) hiddenCode.value = "";
    if (hiddenApplied) hiddenApplied.value = "";

    const branchId = Number(document.getElementById("branchSelect").value);
    const academicYearId = Number(document.getElementById("academicYear").value);
    const selectedLevelName = this.value;
    const branch = branchList.find(b => Number(b.branchId) === branchId);
    const branchLevel = branch && Array.isArray(branch.branchLevels)
        ? branch.branchLevels.find(item => item.level
            && String(item.level.levelName || "").trim().toUpperCase() === String(selectedLevelName || "").trim().toUpperCase())
        : null;
    const levelId = branchLevel && branchLevel.level
        ? Number(branchLevel.level.levelId)
        : null;

    if (!levelId || !Number.isInteger(branchId) || branchId <= 0
            || !Number.isInteger(academicYearId) || academicYearId <= 0) {
        classList = [];
        return;
    }

    void fetchClasses(branchId, academicYearId, levelId).catch(error => {
        console.error("Unable to load classes for the selected level:", error);
        setupDefaultOption(classSelect, "Classes unavailable — retry selection");
        syncSchoolDayTypeField();
    });
}

function handleClassChange() {
    syncSchoolDayTypeField();
    const selectedClassId = Number(this.value);
    const selectedClass = classList.find(c => Number(c.classId) === selectedClassId);
    const code = selectedClass ? selectedClass.classCode : "";
    syncALevelCombinationField(selectedClass);

    const hiddenCode = document.getElementById("hiddenClassCode");
    const hiddenApplied = document.getElementById("hiddenAppliedClass");

    if (hiddenCode) hiddenCode.value = code;
    if (hiddenApplied) hiddenApplied.value = selectedClass
        ? `[${selectedClass.classCode}] ${selectedClass.className}`
        : "";

    const dynExam = document.getElementById("dynamic-exam-container");
    const dynSubj = document.getElementById("dynamic-subjects-container");
    dynExam.textContent = '';
    dynSubj.classList.add("hidden-element");

    if (code === "S1") {
        const tmpl = document.getElementById("tmpl-exam-s1");
        dynExam.appendChild(tmpl.content.cloneNode(true));
    }
    else if (code === "S5") {
        const tmpl = document.getElementById("tmpl-exam-s5");
        dynExam.appendChild(tmpl.content.cloneNode(true));
    }
    else if (code) {
        const tmpl = document.getElementById("tmpl-exam-other");
        dynExam.appendChild(tmpl.content.cloneNode(true));
    }

    if (code !== "") {
        dynSubj.classList.remove("hidden-element");
        if (document.getElementById("subjectsBody").children.length === 0) addSubjectRow();
    }
}

function addSubjectRow() {
    const tmpl = document.getElementById("tmpl-subject-row");
    document.getElementById("subjectsBody").appendChild(tmpl.content.cloneNode(true));
}
function handleTableClick(e) { if (e.target.closest(".btn-icon")) { e.target.closest("tr").remove(); calculateSubjectTotal(); } }

function calculateSubjectTotal() {
    let total = 0;
    document.querySelectorAll("input.subject-mark-input").forEach(input => {
        const val = parseFloat(input.value);
        if (!isNaN(val)) total += val;
    });
    document.getElementById("totalSubjectScore").textContent = String(total);
}

function collectSubjectMarks() {
    const rows =
        document.querySelectorAll(
            "#subjectsBody tr"
        );

    const subjectMarks = [];

    rows.forEach(row => {
        const nameInput =
            row.querySelector(
                "input[name='subject_name[]']"
            );

        const markInput =
            row.querySelector(
                "input[name='subject_mark[]']"
            );

        const gradeInput =
            row.querySelector(
                "input[name='subject_grade[]']"
            );

        if (!nameInput && !markInput && !gradeInput) {
            return;
        }

        const subject =
            nameInput
                ? nameInput.value.trim()
                : "";

        const marks =
            markInput
                ? markInput.value.trim()
                : "";

        const grade =
            gradeInput
                ? gradeInput.value.trim()
                : "";

        /*
         * Subject Marks are stored as JSON on the application.
         * Preserve the existing data shape used by the backend:
         * { subject, marks, grade }.
         */
        if (
            subject !== ""
            || marks !== ""
            || grade !== ""
        ) {
            subjectMarks.push({
                subject,
                marks,
                grade
            });
        }
    });

    return subjectMarks;
}

async function handleFormSubmit(e) {
    e.preventDefault();
    const form = e.target;
    const applicationConfirmation = document.getElementById("application-confirmation");
    if (applicationConfirmation && !applicationConfirmation.checked) {
        showAlert(
            "Confirmation Required",
            "Please review the application and tick the confirmation checkbox before submitting.",
            "warning"
        );
        return;
    }
    const btnSubmit = document.getElementById("btn-submit");
    const btnText = document.getElementById("btn-submit-text");
    const btnSpinner = document.getElementById("btn-submit-spinner");

    const honeypot = document.getElementById("fax_number_trap");
    if (honeypot && honeypot.value.trim() !== "") {
        console.warn("Bot detected by honeypot. Request killed.");
        document.getElementById("final-ref-number").textContent = "APP-2026-U011-" + Math.floor(Math.random() * 900 + 100);
        goToStep(7);
        return;
    }

    const subjectMarks = collectSubjectMarks();

    const incompleteSubject =
        subjectMarks.find(mark =>
            mark.subject === ""
            || mark.marks === ""
            || mark.grade === ""
        );

    if (incompleteSubject) {
        showAlert(
            "Incomplete Subject Marks",
            "Please complete Subject, Marks /100, and Grade for every subject row, or remove the row.",
            "warning"
        );
        return;
    }

    if (btnSubmit) btnSubmit.disabled = true;
    if (btnText) btnText.classList.add("hidden-element");
    if (btnSpinner) btnSpinner.classList.remove("hidden-element");

    // The option value is the branch/year-specific class ID (class codes repeat across schools).
    const selectedClassId = Number(document.getElementById("classSelect").value);
    const selectedClassObj = classList.find(c => Number(c.classId) === selectedClassId);
    const trueClassId = selectedClassObj ? selectedClassObj.classId : null;
    const primaryContactType = getPrimaryContactType();
    const primaryPrefix = primaryContactType === "FATHER"
        ? "father"
        : primaryContactType === "MOTHER"
            ? "mother"
            : "guardian";
    const primaryEmail = form.querySelector(`[name='${primaryPrefix}Email']`);
    const primaryMobile = form.querySelector(`[name='${primaryPrefix}Contact']`);
    const hasOtherPrimaryContact = primaryContactType === "OTHER";

    // MAPPING FRONTEND TO BACKEND: Create the clean ApplicationCreateDTO JSON payload
    const payload = {
        branchId: document.getElementById("branchSelect").value ? parseInt(document.getElementById("branchSelect").value) : null,
        academicYearId: document.getElementById("academicYear")
            && document.getElementById("academicYear").value
                ? parseInt(
                    document.getElementById("academicYear").value,
                    10
                )
                : null,
        joiningTermId: document.getElementById("joiningTerm")
            && document.getElementById("joiningTerm").value
                ? parseInt(
                    document.getElementById("joiningTerm").value,
                    10
                )
                : null,
        branchClassId: trueClassId,
        aLevelCombinationId: isALevelApplicationClass(selectedClassObj)
            && document.getElementById("aLevelCombinationSelect").value
                ? Number(document.getElementById("aLevelCombinationSelect").value)
                : null,
        schoolDayType: String(document.getElementById("level").value || "").trim().toUpperCase() === "NURSERY"
            ? (document.getElementById("schoolDayType").value || "FULL_DAY")
            : "FULL_DAY",

        // Primary contact selection is persisted by the backend.
        primaryContactType: primaryContactType,
        // Keep the existing API fields for compatibility; the backend derives
        // them again from the selected contact to prevent mismatched data.
        primaryEmail: primaryEmail ? primaryEmail.value : "",
        primaryMobile: primaryMobile ? primaryMobile.value : "",

        firstName: form.querySelector("[name='studentName']").value,
        middleName: form.querySelector("[name='middleName']") ? form.querySelector("[name='middleName']").value : "",
        lastName: form.querySelector("[name='studentSurname']").value,
        gender: form.querySelector("input[name='gender']:checked") ? form.querySelector("input[name='gender']:checked").value.toUpperCase() : "MALE",
        dateOfBirth: form.querySelector("[name='dob']") && form.querySelector("[name='dob']").value ? form.querySelector("[name='dob']").value : null,
        dateOfRegistration: form.querySelector("[name='dateOfRegistration']") ? form.querySelector("[name='dateOfRegistration']").value : null,
        nationality: form.querySelector("[name='nationality']") ? form.querySelector("[name='nationality']").value : "Uganda",
        religionId: document.getElementById("religionId") && document.getElementById("religionId").value ? parseInt(document.getElementById("religionId").value) : null,
        bloodGroupId: document.getElementById("bloodGroupId") && document.getElementById("bloodGroupId").value ? parseInt(document.getElementById("bloodGroupId").value) : null,
        categoryId: document.getElementById("categoryId") && document.getElementById("categoryId").value ? parseInt(document.getElementById("categoryId").value) : null,

        addressHouse: form.querySelector("[name='addressHouse']") ? form.querySelector("[name='addressHouse']").value : "",
        addressStreet: form.querySelector("[name='addressStreet']") ? form.querySelector("[name='addressStreet']").value : "",
        addressVillage: form.querySelector("[name='addressVillage']") ? form.querySelector("[name='addressVillage']").value : "",
        addressDistrict: form.querySelector("[name='addressDistrict']") ? form.querySelector("[name='addressDistrict']").value : "",
        addressState: form.querySelector("[name='addressState']") ? form.querySelector("[name='addressState']").value : "",
        addressPostal: form.querySelector("[name='addressPostal']") ? form.querySelector("[name='addressPostal']").value : "",

        fatherName: form.querySelector("[name='fatherName']") ? form.querySelector("[name='fatherName']").value : "",
        fatherAge: form.querySelector("[name='fatherAge']") && form.querySelector("[name='fatherAge']").value ? parseInt(form.querySelector("[name='fatherAge']").value) : null,
        fatherContact: form.querySelector("[name='fatherContact']") ? form.querySelector("[name='fatherContact']").value : "",
        fatherEducation: form.querySelector("[name='fatherEducation']") ? form.querySelector("[name='fatherEducation']").value : "",
        fatherOccupation: form.querySelector("[name='fatherOccupation']") ? form.querySelector("[name='fatherOccupation']").value : "",
        fatherEmail: form.querySelector("[name='fatherEmail']") ? form.querySelector("[name='fatherEmail']").value : "",

        motherName: form.querySelector("[name='motherName']") ? form.querySelector("[name='motherName']").value : "",
        motherAge: form.querySelector("[name='motherAge']") && form.querySelector("[name='motherAge']").value ? parseInt(form.querySelector("[name='motherAge']").value) : null,
        motherContact: form.querySelector("[name='motherContact']") ? form.querySelector("[name='motherContact']").value : "",
        motherEducation: form.querySelector("[name='motherEducation']") ? form.querySelector("[name='motherEducation']").value : "",
        motherOccupation: form.querySelector("[name='motherOccupation']") ? form.querySelector("[name='motherOccupation']").value : "",
        motherEmail: form.querySelector("[name='motherEmail']") ? form.querySelector("[name='motherEmail']").value : "",

        guardianName: hasOtherPrimaryContact && form.querySelector("[name='guardianName']") ? form.querySelector("[name='guardianName']").value : "",
        guardianMobile: hasOtherPrimaryContact && form.querySelector("[name='guardianContact']") ? form.querySelector("[name='guardianContact']").value : "",
        guardianEmail: hasOtherPrimaryContact && form.querySelector("[name='guardianEmail']") ? form.querySelector("[name='guardianEmail']").value : "",
        guardianAge: hasOtherPrimaryContact && form.querySelector("[name='guardianAge']") && form.querySelector("[name='guardianAge']").value ? parseInt(form.querySelector("[name='guardianAge']").value) : null,
        guardianEducation: hasOtherPrimaryContact && form.querySelector("[name='guardianEducation']") ? form.querySelector("[name='guardianEducation']").value : "",
        guardianOccupation: hasOtherPrimaryContact && form.querySelector("[name='guardianOccupation']") ? form.querySelector("[name='guardianOccupation']").value : "",
        guardianRelation: hasOtherPrimaryContact && form.querySelector("[name='guardianRelation']") ? form.querySelector("[name='guardianRelation']").value : "",
        guardianLocation: hasOtherPrimaryContact && form.querySelector("[name='guardianLocation']") ? form.querySelector("[name='guardianLocation']").value : "",

        previousSchool: form.querySelector("[name='formerSchool']") ? form.querySelector("[name='formerSchool']").value : "",
        formerSchoolCode: form.querySelector("[name='formerSchoolCode']") ? form.querySelector("[name='formerSchoolCode']").value : "",
        formerSchoolLin: form.querySelector("[name='formerSchoolLin']") ? form.querySelector("[name='formerSchoolLin']").value : "",
        pleRef: form.querySelector("[name='pleRef']") ? form.querySelector("[name='pleRef']").value : "",
        pleScore: form.querySelector("[name='pleScore']") && form.querySelector("[name='pleScore']").value ? parseFloat(form.querySelector("[name='pleScore']").value) : null,
        uceRef: form.querySelector("[name='uceRef']") ? form.querySelector("[name='uceRef']").value : "",
        uceScore: form.querySelector("[name='uceScore']") && form.querySelector("[name='uceScore']").value ? parseFloat(form.querySelector("[name='uceScore']").value) : null,
        /*
         * Subject Marks are entered through the dynamic table, not through a
         * single subjectMarks form control. Serialize those rows explicitly
         * before sending the ApplicationCreateDTO JSON payload.
         */
        subjectMarks: JSON.stringify(
            subjectMarks
        ),
        scholarshipStatus: form.querySelector("[name='scholarshipStatus']") ? form.querySelector("[name='scholarshipStatus']").value : "",
        moreInfo: form.querySelector("[name='moreInfo']") ? form.querySelector("[name='moreInfo']").value : ""
    };

    try {
        const response = await fetch("/api/public/applications/submit", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        const result = await response.json();

        if (response.ok && result.applicationNo) {
            const fileData = new FormData();
            const photoInput = document.getElementById("photoInput");
            if (photoInput && photoInput.files.length > 0) {
                fileData.append("photo", photoInput.files[0]);
            }
            const docInputs = document.querySelectorAll("input[type='file'][name='prevMarks']");
            docInputs.forEach(input => {
                if (input.files && input.files.length > 0) {
                    for (let i = 0; i < input.files.length; i++) {
                        fileData.append("documents", input.files[i]);
                    }
                }
            });
            if (fileData.has("photo") || fileData.has("documents")) {
                try {
                    await fetch('/api/public/applications/' + result.applicationNo + '/upload', {
                        method: 'POST',
                        body: fileData
                    });
                } catch (uploadErr) {
                    console.warn("File upload issue:", uploadErr);
                }
            }
            try {
                const sessionForm = new URLSearchParams();
                sessionForm.append("ref_number", result.applicationNo);
                sessionForm.append("dob", payload.dateOfBirth || "");

                const sessionRes = await fetch('/api/public/applications/status', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: sessionForm
                });

                const sessionData = await sessionRes.json();
                sessionData.guest_auth_token = undefined;
                if (sessionData.success && sessionData.guest_auth_token) {
                    sessionStorage.setItem('guest_auth_token', sessionData.guest_auth_token);
                }
            } catch (sessionErr) {
                console.warn("Could not generate guest print session:", sessionErr);
            }
            document.getElementById("final-ref-number").textContent = String(result.applicationNo);
            goToStep(7);

            const printBtn = document.getElementById("downloadPdfBtn");
            const newBtn = printBtn.cloneNode(true);
            printBtn.parentNode.replaceChild(newBtn, printBtn);

            newBtn.addEventListener("click", () => {
                window.open('/apply/print_application?ref=' + result.applicationNo, '_blank');
            });

        } else {
            showAlert('Error', String(result.message || result.error || "Submission failed."), 'error');
            if (btnSubmit) btnSubmit.disabled = false;
            if (btnText) btnText.classList.remove("hidden-element");
            if (btnSpinner) btnSpinner.classList.add("hidden-element");
        }
    } catch (error) {
        showAlert('Network Error', 'Please check connection.', 'error');
        if (btnSubmit) btnSubmit.disabled = false;
        if (btnText) btnText.classList.remove("hidden-element");
        if (btnSpinner) btnSpinner.classList.add("hidden-element");
    }
}
// =======================================================
// CSP-SAFE: ENFORCE +256 PREFIX ON PHONE FIELDS
// =======================================================
document.addEventListener("DOMContentLoaded", function() {
    // Select all the visible display inputs
    const displayInputs = document.querySelectorAll('.phone-padded');

    displayInputs.forEach(displayInput => {
        displayInput.addEventListener('input', function() {
            // Find the hidden input that matches this display input
            const hiddenId = this.id.replace('_display', '_hidden');
            const hiddenInput = document.getElementById(hiddenId);

            if (hiddenInput) {
                if (this.id === 'primaryMobile_display') {
                    // Primary is required, so always prepend +256
                    hiddenInput.value = '+256 ' + this.value;
                } else {
                    // Others are optional, so only prepend if they typed something
                    hiddenInput.value = this.value ? '+256 ' + this.value : '';
                }
            }
        });
    });
});
