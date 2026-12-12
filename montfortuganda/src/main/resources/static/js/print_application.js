/**
 * Public printable application receipt.
 *
 * The receipt is session-protected. No application number or branch ID is
 * accepted from the URL for data access.
 */

/**
 * @typedef {Object} ErpApplicationData
 * @property {string} [branch_name]
 * @property {string} [branch_location]
 * @property {string} [ref_number]
 * @property {string} [date_of_registration]
 * @property {string} [scholarship_status]
 * @property {string} [receipt_status]
 * @property {string} [application_status]
 * @property {string} [current_stage]
 * @property {string} [verification_status]
 * @property {string} [document_status]
 * @property {string} [test_status]
 * @property {string} [fee_decision_status]
 * @property {string} [scholarship_workflow_status]
 * @property {string} [payment_status]
 * @property {string} [admission_status]
 * @property {boolean} [workflow_locked]
 * @property {boolean} [school_logo_available]
 * @property {boolean} [applicant_photo_available]
 * @property {boolean} [show_school_day_type]
 * @property {boolean} [show_a_level_combination]
 * @property {boolean} [guardian_details_available]
 * @property {string} [a_level_selection_status]
 * @property {string} [student_name]
 * @property {string} [middle_name]
 * @property {string} [student_surname]
 * @property {string} [gender]
 * @property {string} [dob]
 * @property {string} [nationality]
 * @property {string} [academic_year]
 * @property {string} [term]
 * @property {string} [applied_class]
 * @property {string} [class_code]
 * @property {string} [level]
 * @property {string} [photo_path]
 * @property {string} [primary_contact_type]
 * @property {string} [primary_email]
 * @property {string} [primary_mobile]
 * @property {string} [father_name]
 * @property {string} [father_contact]
 * @property {string} [father_email]
 * @property {string} [father_occupation]
 * @property {string} [father_education]
 * @property {string} [father_age]
 * @property {string} [mother_name]
 * @property {string} [mother_contact]
 * @property {string} [mother_email]
 * @property {string} [mother_occupation]
 * @property {string} [mother_education]
 * @property {string} [mother_age]
 * @property {string} [guardian_name]
 * @property {string} [guardian_relation]
 * @property {string} [guardian_contact]
 * @property {string} [guardian_email]
 * @property {string} [guardian_occupation]
 * @property {string} [guardian_education]
 * @property {string} [guardian_age]
 * @property {string} [guardian_location]
 * @property {string} [address_house]
 * @property {string} [address_street]
 * @property {string} [address_village]
 * @property {string} [address_district]
 * @property {string} [address_state]
 * @property {string} [address_postal]
 * @property {string} [former_school]
 * @property {string} [former_school_code]
 * @property {string} [former_school_lin]
 * @property {string} [ple_ref]
 * @property {string} [ple_score]
 * @property {string} [uce_ref]
 * @property {string} [uce_score]
 * @property {string} [subject_marks]
 * @property {string} [more_info]
 * @property {string} [a_level_combination_code]
 * @property {string} [a_level_combination_name]
 * @property {string} [a_level_principal_subject_1]
 * @property {string} [a_level_principal_subject_2]
 * @property {string} [a_level_principal_subject_3]
 * @property {string} [a_level_subsidiary_subject]
 */

let receiptLoaderToken = null;
let receiptReadyToPrint = false;
let printPreparationToken = null;
let printCleanupTimer = null;
let printInProgress = false;

if (typeof window.showLoader === 'function') {
    receiptLoaderToken =
        window.showLoader(
            'Loading application receipt...'
        );
}

document.addEventListener(
    'DOMContentLoaded',
    () => {
        bindPrintButton();
        bindLogoFallback();
        setGeneratedTimestamp();
        loadReceipt();
    }
);

function bindPrintButton() {
    const printButton =
        document.getElementById(
            'triggerPrintBtn'
        );

    if (!printButton) {
        return;
    }

    printButton.disabled = true;
    printButton.setAttribute('aria-disabled', 'true');

    printButton.addEventListener(
        'click',
        () => {
            if (!receiptReadyToPrint) {
                return;
            }

            beginReceiptPrint();
        }
    );
}


/**
 * Starts the existing global ERP action feedback, then opens the native
 * print dialog. Receipt images and fonts are already awaited by loadReceipt(),
 * so no asynchronous work is required between the user click and print().
 */
function beginReceiptPrint() {
    if (printInProgress) {
        return;
    }

    printInProgress = true;

    if (window.erpActionFeedback
        && typeof window.erpActionFeedback.start === 'function') {
        printPreparationToken =
            window.erpActionFeedback.start(
                'Preparing application receipt for printing...'
            );
    }

    /* Allow the existing feedback UI one paint before opening the dialog. */
    window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
            window.setTimeout(() => {
                try {
                    window.print();
                } catch (error) {
                    finishReceiptPrint();
                    console.error('Could not open the print dialog.', error);
                }
            }, 80);
        });
    });

    /* Fallback for browsers that do not dispatch afterprint reliably. */
    window.clearTimeout(printCleanupTimer);
    printCleanupTimer = window.setTimeout(
        () => {
            if (printInProgress && !document.hasFocus()) {
                finishReceiptPrint();
            }
        },
        120000
    );
}

function finishReceiptPrint() {
    window.clearTimeout(printCleanupTimer);
    printCleanupTimer = null;

    if (printPreparationToken
        && window.erpActionFeedback
        && typeof window.erpActionFeedback.end === 'function') {
        window.erpActionFeedback.end(printPreparationToken);
    }

    printPreparationToken = null;
    printInProgress = false;
}

window.addEventListener('afterprint', finishReceiptPrint);
window.addEventListener('focus', () => {
    if (printInProgress) {
        /* afterprint normally fires first; this is a safe browser fallback. */
        window.setTimeout(() => {
            if (printInProgress) {
                finishReceiptPrint();
            }
        }, 500);
    }
});

function bindLogoFallback() {
    const schoolLogo =
        document.getElementById(
            'schoolLogo'
        );

    if (!schoolLogo) {
        return;
    }

    /*
     * Do not substitute the global Montfort logo when a Branch logo is
     * unavailable. The receipt must represent the selected school.
     */
    schoolLogo.addEventListener(
        'error',
        () => {
            schoolLogo.classList.add(
                'hidden-element'
            );
        }
    );
}

function combineFields(
    fields,
    separator
) {
    const valid =
        fields.filter(
            value =>
                value !== null
                && value !== undefined
                && String(value).trim() !== ''
        );

    return valid.length > 0
        ? valid.join(separator)
        : '-';
}

function displayField(
    value
) {
    if (value === null
        || value === undefined
        || value === '') {
        return '-';
    }

    const normalized =
        String(value).trim();

    return normalized !== ''
        ? normalized
        : '-';
}

function displayAgeField(
    value
) {
    if (value === null
        || value === undefined
        || String(value).trim() === ''
        || String(value).trim() === '0') {
        return '-';
    }

    return displayField(value);
}

function formatReceiptDate(
    value
) {
    if (value === null
        || value === undefined
        || String(value).trim() === '') {
        return '-';
    }

    const normalized =
        String(value).trim();

    const isoMatch =
        normalized.match(
            /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/
        );

    if (isoMatch) {
        return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
    }

    return displayField(value);
}

function setElementText(
    id,
    text
) {
    const element =
        document.getElementById(id);

    if (element) {
        element.textContent = text;
    }
}

function humanizeEnum(
    value
) {
    const normalized =
        String(value || '')
            .trim();

    if (!normalized) {
        return '-';
    }

    return normalized
        .toLowerCase()
        .replace(/_/g, ' ')
        .replace(
            /\b\w/g,
            character =>
                character.toUpperCase()
        );
}

function renderSubjectsSecurely(
    containerId,
    jsonValue
) {
    const container =
        document.getElementById(
            containerId
        );

    if (!container) {
        return;
    }

    while (container.firstChild) {
        container.removeChild(
            container.firstChild
        );
    }

    if (!jsonValue
        || String(jsonValue).trim() === '') {
        appendSubjectMessage(
            container,
            'No specific subjects declared.'
        );
        return;
    }

    try {
        const parsed =
            typeof jsonValue === 'string'
                ? JSON.parse(jsonValue)
                : jsonValue;

        if (!Array.isArray(parsed)
            || parsed.length === 0) {
            appendSubjectMessage(
                container,
                'No subjects declared.'
            );
            return;
        }

        const table =
            document.createElement(
                'table'
            );

        table.className =
            'secure-marks-table';

        const thead =
            document.createElement(
                'thead'
            );

        const headingRow =
            document.createElement(
                'tr'
            );

        [
            'Subject Name',
            'Marks Submitted',
            'Grade'
        ].forEach(
            heading => {
                const cell =
                    document.createElement(
                        'th'
                    );

                cell.textContent =
                    heading;

                headingRow.appendChild(
                    cell
                );
            }
        );

        thead.appendChild(
            headingRow
        );

        table.appendChild(
            thead
        );

        const tbody =
            document.createElement(
                'tbody'
            );

        parsed.forEach(
            subject => {
                const values =
                    subject
                    && typeof subject === 'object'
                        ? Object.values(subject)
                        : [];

                const name =
                    subject?.name
                    || subject?.subject
                    || values[0]
                    || '-';

                const mark =
                    subject?.mark
                    || subject?.marks
                    || values[1]
                    || '-';

                const grade =
                    subject?.grade
                    || values[2]
                    || '-';

                const row =
                    document.createElement(
                        'tr'
                    );

                [
                    name,
                    mark,
                    grade
                ].forEach(
                    value => {
                        const cell =
                            document.createElement(
                                'td'
                            );

                        cell.textContent =
                            displayField(value);

                        row.appendChild(
                            cell
                        );
                    }
                );

                tbody.appendChild(
                    row
                );
            }
        );

        table.appendChild(
            tbody
        );

        container.appendChild(
            table
        );
    } catch (error) {
        appendSubjectMessage(
            container,
            displayField(jsonValue)
        );
    }
}

function appendSubjectMessage(
    container,
    message
) {
    const span =
        document.createElement(
            'span'
        );

    span.className = 'value';
    span.textContent = message;

    container.appendChild(span);
}

async function loadReceipt() {
    const urlParams =
        new URLSearchParams(
            window.location.search
        );

    const cosmeticStudentName =
        urlParams.get('student')
        || 'Student';

    document.title =
        `Application Receipt - ${cosmeticStudentName}`;

    try {
        const response =
            await fetch(
                '/api/public/applications/receipt',
                {
                    method: 'GET',
                    credentials: 'same-origin',
                    cache: 'no-store',
                    headers: {
                        'Accept':
                            'application/json'
                    }
                }
            );

        if (response.status === 403) {
            throw new Error(
                'SESSION_EXPIRED'
            );
        }

        if (!response.ok) {
            throw new Error(
                `Receipt request failed with status ${response.status}.`
            );
        }

        const payload =
            await response.json();

        if (!payload
            || payload.success !== true
            || !payload.data) {
            throw new Error(
                payload?.message
                || 'Could not load application receipt.'
            );
        }

        renderReceipt(
            payload.data
        );

        /*
         * Keep the global loader active until the complete receipt has been
         * rendered and any visible receipt images have either loaded or
         * failed safely. This prevents a partially populated receipt from
         * being revealed to the user.
         */
        await waitForReceiptImages();
        if (document.fonts && document.fonts.ready) {
            await document.fonts.ready;
        }

        receiptReadyToPrint = true;
        const printButton = document.getElementById('triggerPrintBtn');
        if (printButton) {
            printButton.disabled = false;
            printButton.setAttribute('aria-disabled', 'false');
        }

        finishReceiptLoading();
    } catch (error) {
        console.error(error);

        finishReceiptLoading();

        if (error.message
            === 'SESSION_EXPIRED') {
            showReceiptError(
                'Session Expired',
                'Your secure session has expired. Please verify your application again.'
            );
            return;
        }

        showReceiptError(
            'Application Error',
            error.message
            || 'Secure network error loading application receipt.'
        );
    }
}

function finishReceiptLoading() {
    document.body.classList.remove(
        'print-receipt-loading'
    );

    if (receiptLoaderToken
        && typeof window.hideLoader
        === 'function') {
        window.hideLoader(
            receiptLoaderToken
        );

        receiptLoaderToken = null;
    }
}

function waitForReceiptImages() {
    const imageElements =
        [
            document.getElementById(
                'schoolLogo'
            ),
            document.getElementById(
                'student_photo'
            )
        ].filter(
            element =>
                element
                && !element.classList.contains(
                    'hidden-element'
                )
                && element.getAttribute('src')
        );

    if (imageElements.length === 0) {
        return Promise.resolve();
    }

    return Promise.all(
        imageElements.map(
            imageElement =>
                new Promise(resolve => {
                    if (imageElement.complete) {
                        resolve();
                        return;
                    }

                    let settled = false;

                    const settle = () => {
                        if (settled) {
                            return;
                        }

                        settled = true;
                        window.clearTimeout(
                            timeoutId
                        );
                        imageElement.removeEventListener(
                            'load',
                            settle
                        );
                        imageElement.removeEventListener(
                            'error',
                            settle
                        );
                        resolve();
                    };

                    const timeoutId =
                        window.setTimeout(
                            settle,
                            8000
                        );

                    imageElement.addEventListener(
                        'load',
                        settle,
                        {
                            once: true
                        }
                    );

                    imageElement.addEventListener(
                        'error',
                        settle,
                        {
                            once: true
                        }
                    );
                })
        )
    ).then(
        () => undefined
    );
}

/**
 * @param {ErpApplicationData} app
 */
function renderReceipt(
    app
) {
    setElementText(
        'branch_name',
        displayField(
            app.branch_name
            || 'School'
        )
    );

    setElementText(
        'branch_location',
        displayField(
            app.branch_location
            || 'Uganda'
        )
    );

    setElementText(
        'ref_number',
        displayField(
            app.ref_number
        )
    );
    setElementText(
        'footer_ref_number',
        displayField(app.ref_number)
    );

    setElementText(
        'date_of_registration',
        formatReceiptDate(
            app.date_of_registration
        )
    );

    renderScholarshipStatus(app);
    renderWorkflowStatus(app);
    renderSchoolLogo(app);
    renderStudentDetails(app);
    renderPhoto(app);
    renderContacts(app);
    renderParentGuardianDetails(app);
    renderAddress(app);
    renderAcademicHistory(app);
    renderALevelCombination(app);
}

function renderScholarshipStatus(
    app
) {
    const scholarship =
        String(
            app.scholarship_status
            || app.scholarship_workflow_status
            || ''
        ).trim();

    const container =
        document.getElementById(
            'schol_container'
        );

    if (!container) {
        return;
    }

    const normalized =
        scholarship.toLowerCase();

    if (!scholarship
        || normalized === 'none'
        || normalized === 'not_applied'
        || normalized === 'not applied') {
        container.classList.add(
            'hidden-element'
        );
        return;
    }

    setElementText(
        'schol_val',
        humanizeEnum(
            scholarship
        )
    );

    container.classList.remove(
        'hidden-element'
    );
}

function renderWorkflowStatus(
    app
) {
    const rawStatus =
        app.receipt_status
        || app.current_stage
        || app.application_status
        || app.status
        || 'PENDING';

    const status =
        humanizeEnum(
            rawStatus
        );

    const statusElement =
        document.getElementById(
            'status_val'
        );

    if (!statusElement) {
        return;
    }

    const normalized =
        String(rawStatus)
            .trim()
            .toUpperCase();

    let statusClass =
        'status-pending';

    if (normalized === 'ENROLLED'
        || normalized === 'ADMITTED'
        || normalized === 'FINAL_ADMISSION'
        || normalized === 'APPROVED') {
        statusClass =
            'status-admitted';
    } else if (normalized === 'REJECTED'
        || normalized === 'CLOSED') {
        statusClass =
            'status-rejected';
    }

    statusElement.textContent =
        status;

    statusElement.className =
        `meta-value ${statusClass}`;
}

function renderSchoolLogo(
    app
) {
    const schoolLogo =
        document.getElementById(
            'schoolLogo'
        );

    if (!schoolLogo) {
        return;
    }

    if (app.school_logo_available === false) {
        schoolLogo.classList.add(
            'hidden-element'
        );
        return;
    }

    schoolLogo.classList.remove(
        'hidden-element'
    );

    /*
     * Assign after the verified receipt response is available. The timestamp
     * prevents a stale image from surviving a Branch logo change.
     */
    schoolLogo.src =
        `/api/public/applications/receipt/logo?v=${Date.now()}`;
}

function renderStudentDetails(
    app
) {
    setElementText(
        'full_name',
        combineFields(
            [
                app.student_name,
                app.middle_name,
                app.student_surname
            ],
            ' '
        )
    );

    setElementText(
        'gender',
        displayField(app.gender)
    );

    setElementText(
        'dob',
        formatReceiptDate(app.dob)
    );

    setElementText(
        'nationality',
        displayField(app.nationality)
    );

    setElementText(
        'acad_year',
        displayField(app.academic_year)
    );

    setElementText(
        'acad_term_only',
        displayField(app.term)
    );

    const classCode =
        app.class_code
            ? `[${app.class_code}]`
            : '';

    setElementText(
        'applied_class',
        combineFields(
            [
                app.applied_class,
                classCode
            ],
            ' '
        )
    );

    setElementText(
        'level',
        displayField(app.level)
    );

    const schoolDayTypeContainer = document.getElementById(
        'school_day_type_container'
    );
    const educationPlacementRow = document.getElementById(
        'education_placement_row'
    );
    const showSchoolDayType = app.show_school_day_type === true;

    if (showSchoolDayType) {
        const schoolDayType = String(
            app.school_day_type || 'FULL_DAY'
        ).trim().toUpperCase();

        setElementText(
            'school_day_type',
            schoolDayType === 'HALF_DAY' ? 'Half Day' : 'Full Day'
        );
        schoolDayTypeContainer?.classList.remove('hidden-element');
        educationPlacementRow?.classList.remove('two-col');
        educationPlacementRow?.classList.add('three-col');
    } else {
        schoolDayTypeContainer?.classList.add('hidden-element');
        educationPlacementRow?.classList.remove('three-col');
        educationPlacementRow?.classList.add('two-col');
    }
}

function renderPhoto(
    app
) {
    const photoElement =
        document.getElementById(
            'student_photo'
        );

    const noPhotoElement =
        document.getElementById(
            'no_photo'
        );

    if (!photoElement
        || !noPhotoElement) {
        return;
    }

    if (app.applicant_photo_available === false
        || !app.photo_path) {

        photoElement.classList.add(
            'hidden-element'
        );

        noPhotoElement.classList.remove(
            'hidden-element'
        );

        noPhotoElement.style.display =
            '';

        return;
    }

    photoElement.addEventListener(
        'error',
        () => {
            photoElement.classList.add(
                'hidden-element'
            );

            noPhotoElement.classList.remove(
                'hidden-element'
            );

            noPhotoElement.style.display =
                '';
        },
        {
            once: true
        }
    );

    photoElement.src =
        `/api/public/applications/receipt/photo?v=${Date.now()}`;

    photoElement.classList.remove(
        'hidden-element'
    );

    noPhotoElement.classList.add(
        'hidden-element'
    );

    noPhotoElement.style.display =
        'none';
}

function renderContacts(
    app
) {
    const primaryContactType =
        String(
            app.primary_contact_type
            || ''
        ).trim().toUpperCase();

    const primaryContactLabel =
        primaryContactType === 'FATHER'
            ? 'Father'
            : primaryContactType === 'MOTHER'
                ? 'Mother'
                : primaryContactType === 'OTHER'
                    ? 'Other'
                    : '';

    setElementText(
        'primary_contact_type',
        displayField(
            primaryContactLabel
        )
    );

    setElementText(
        'primary_email',
        displayField(
            app.primary_email
        )
    );

    setElementText(
        'primary_mobile',
        displayField(
            app.primary_mobile
        )
    );
}

function renderParentGuardianDetails(
    app
) {
    setElementText('father_name', displayField(app.father_name));
    setElementText('father_contact', displayField(app.father_contact));
    setElementText('father_email', displayField(app.father_email));
    setElementText('father_occupation', displayField(app.father_occupation));
    setElementText('father_education', displayField(app.father_education));
    setElementText('father_age', displayAgeField(app.father_age));

    setElementText('mother_name', displayField(app.mother_name));
    setElementText('mother_contact', displayField(app.mother_contact));
    setElementText('mother_email', displayField(app.mother_email));
    setElementText('mother_occupation', displayField(app.mother_occupation));
    setElementText('mother_education', displayField(app.mother_education));
    setElementText('mother_age', displayAgeField(app.mother_age));

    const guardianContainer = document.getElementById(
        'guardian_profile_container'
    );
    if (!guardianContainer || app.guardian_details_available !== true) {
        guardianContainer?.classList.add('hidden-element');
        return;
    }

    const guardianFields = [
        ['guardian_name', app.guardian_name],
        ['guardian_relation', app.guardian_relation],
        ['guardian_contact', app.guardian_contact],
        ['guardian_email', app.guardian_email],
        ['guardian_occupation', app.guardian_occupation],
        ['guardian_location', app.guardian_location]
    ];

    guardianFields.forEach(([id, value]) => {
        setElementText(id, displayField(value));
        const item = document.getElementById(`${id}_item`);
        if (item) {
            item.classList.toggle('hidden-element', !hasReceiptValue(value));
        }
    });

    const hasGuardianGridField = guardianFields
        .filter(([id]) => id !== 'guardian_location')
        .some(([, value]) => hasReceiptValue(value));
    document.getElementById('guardian_fields_row')
        ?.classList.toggle('hidden-element', !hasGuardianGridField);
    document.getElementById('guardian_location_row')
        ?.classList.toggle(
            'hidden-element',
            !hasReceiptValue(app.guardian_location)
        );

    const educationAge = combineFields(
        [
            app.guardian_education,
            hasReceiptValue(app.guardian_age)
                ? `Age: ${app.guardian_age}`
                : null
        ],
        ' | '
    );
    setElementText('guardian_edu_age', educationAge);
    document.getElementById('guardian_edu_age_item')
        ?.classList.toggle(
            'hidden-element',
            !hasReceiptValue(app.guardian_education)
                && !hasReceiptValue(app.guardian_age)
        );

    guardianContainer.classList.remove('hidden-element');
}

function hasReceiptValue(value) {
    return value !== null
        && value !== undefined
        && String(value).trim() !== '';
}

function renderAddress(
    app
) {
    setElementText(
        'address_house_street',
        combineFields(
            [
                app.address_house,
                app.address_street
            ],
            ' / '
        )
    );

    setElementText(
        'address_village_district',
        combineFields(
            [
                app.address_village,
                app.address_district
            ],
            ' / '
        )
    );

    setElementText(
        'address_region_postal',
        combineFields(
            [
                app.address_state,
                app.address_postal
            ],
            ' / '
        )
    );
}

function normalizeReceiptEducationLevel(value) {
    const token = String(value || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');

    if ([
        'NURSERY', 'PREPRIMARY', 'PREPRIMARYEDUCATION',
        'PREPRIMARYLEVEL', 'EARLYCHILDHOOD', 'EARLYCHILDHOODEDUCATION', 'ECD'
    ].includes(token)) {
        return 'NURSERY';
    }

    if ([
        'SENIORSECONDARY', 'SENIORSECONDARYEDUCATION',
        'SENIORSECONDARYLEVEL', 'UPPERSECONDARY', 'ADVANCEDLEVEL',
        'ALEVEL', 'SENIOR'
    ].includes(token)) {
        return 'SENIOR SECONDARY';
    }

    return token;
}

function renderALevelCombination(app) {
    const section = document.getElementById(
        'a_level_combination_section'
    );
    const container = document.getElementById(
        'a_level_combination_container'
    );

    if (!section || !container || app.show_a_level_combination !== true) {
        section?.classList.add('hidden-element');
        return;
    }

    const combinationName = String(app.a_level_combination_name || '').trim();
    const combinationCode = String(app.a_level_combination_code || '').trim();
    const principalSubjects = [
        app.a_level_principal_subject_1,
        app.a_level_principal_subject_2,
        app.a_level_principal_subject_3
    ].map(value => String(value || '').trim()).filter(Boolean);
    const subsidiarySubject = String(
        app.a_level_subsidiary_subject || ''
    ).trim();

    if (!combinationName && !combinationCode
        && principalSubjects.length === 0 && !subsidiarySubject) {
        section.classList.add('hidden-element');
        return;
    }

    /* Display the combination name only; the code duplicates this label. */
    setElementText(
        'a_level_combination',
        displayField(combinationName)
    );
    setElementText(
        'a_level_principal_subjects',
        principalSubjects.length ? principalSubjects.join(', ') : '-'
    );
    setElementText(
        'a_level_subsidiary_subject',
        displayField(subsidiarySubject)
    );
    section.classList.remove('hidden-element');
}

function renderAcademicHistory(
    app
) {
    setElementText(
        'former_school',
        displayField(
            app.former_school
        )
    );

    setElementText(
        'former_school_code',
        displayField(
            app.former_school_code
        )
    );

    setElementText(
        'former_school_lin',
        displayField(
            app.former_school_lin
        )
    );

    setElementText(
        'ple_ref_score',
        combineFields(
            [
                app.ple_ref,
                app.ple_score
            ],
            ' / '
        )
    );

    setElementText(
        'uce_ref_score',
        combineFields(
            [
                app.uce_ref,
                app.uce_score
            ],
            ' / '
        )
    );

    renderSubjectsSecurely(
        'subject_marks_container',
        app.subject_marks
    );

    setElementText(
        'more_info',
        displayField(
            app.more_info
            || 'None declared.'
        )
    );

    const moreInfoElement =
        document.getElementById(
            'more_info'
        );

    if (moreInfoElement) {
        moreInfoElement.classList.add(
            'value'
        );
    }
}

function showReceiptError(
    title,
    message
) {
    if (typeof window.showSessionTimeoutModal
        === 'function') {
        window.showSessionTimeoutModal(
            {
                title,
                message,
                buttonText: 'Return',
                redirectUrl:
                    '/apply/status'
            }
        );
        return;
    }

    window.location.href =
        '/apply/status';
}

function setGeneratedTimestamp() {
    const timestampElement =
        document.getElementById(
            'generated_timestamp'
        );

    if (!timestampElement) {
        return;
    }

    const now =
        new Date();

    const options = {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    };

    timestampElement.textContent =
        window.erpDate
            ? window.erpDate.formatDateTime(
                now.toISOString(),
                ''
            )
            : now.toLocaleString();
}
