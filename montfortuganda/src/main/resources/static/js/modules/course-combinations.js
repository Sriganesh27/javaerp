/* global apiGet, apiPost, apiPut, apiPatch, showSuccessMessage, showErrorMessage */
(() => {
    'use strict';

    const VIEW_NAME = 'course-combinations';

    const API = Object.freeze({
        subjects: '/subjects',
        combinations: '/school/a-level-combinations'
    });

    document.addEventListener('viewLoaded', event => {
        if (
            event.detail?.role !== 'admin' ||
            event.detail?.view !== VIEW_NAME
        ) {
            return;
        }

        const initialization = initCourseCombinations();

        if (typeof event.detail.waitUntil === 'function') {
            event.detail.waitUntil(initialization);
        }

        initialization.catch(error => {
            console.error(
                'Course Combinations initialization failed.',
                error
            );

            notifyError(
                readError(error, 'Unable to open Course Combinations.')
            );
        });
    });

    async function initCourseCombinations() {

        const root = document.querySelector(
            '#ba-course-combinations-view'
        );

        if (!root || root.dataset.initialized === 'true') {
            return null;
        }

        root.dataset.initialized = 'true';

        const q = selector => root.querySelector(selector);

        const el = {
            tableView: q('#course-combinations-table-view'),
            formView: q('#course-combinations-form-view'),
            detailsView: q('#course-combinations-details-view'),

            add: q('#course-combinations-add-btn'),
            refresh: q('#course-combinations-refresh-btn'),

            filterForm: q('#course-combinations-filter-form'),
            searchButton: q('#course-combinations-filter-form button[type="submit"]'),
            reset: q('#course-combinations-reset-btn'),

            statusFilter: q('#course-combinations-status-filter'),
            search: q('#course-combinations-search'),

            // Optional: supported when present in the HTML.
            subsidiaryFilter: q(
                '#course-combinations-subsidiary-filter'
            ),

            body: q('#course-combinations-table-body'),
            template: q('#course-combinations-row-template'),

            pageSize: q('#course-combinations-page-size'),
            pageInfo: q('#course-combinations-page-info'),
            prev: q('#course-combinations-prev-btn'),
            next: q('#course-combinations-next-btn'),

            form: q('#course-combinations-form'),
            recordId: q('#course-combinations-record-id'),
            code: q('#course-combinations-code'),
            name: q('#course-combinations-name'),

            principal: [
                q('#course-combinations-principal-1'),
                q('#course-combinations-principal-2'),
                q('#course-combinations-principal-3')
            ],

            subsidiary: q('#course-combinations-subsidiary'),

            formBack: q('#course-combinations-form-back-btn'),
            cancel: q('#course-combinations-cancel-btn'),
            save: q('#course-combinations-save-btn'),

            formError: q('#course-combinations-form-error'),
            formErrorText: q('#course-combinations-form-error-text'),

            detailName: q('#course-combinations-detail-name'),
            detailStatus: q('#course-combinations-detail-status'),

            detailPrincipal: [
                q('#course-combinations-detail-principal-1'),
                q('#course-combinations-detail-principal-2'),
                q('#course-combinations-detail-principal-3')
            ],

            detailSubsidiary: q(
                '#course-combinations-detail-subsidiary'
            ),

            detailBack: q('#course-combinations-details-back-btn'),
            detailEdit: q('#course-combinations-details-edit-btn'),
            detailStatusBtn: q(
                '#course-combinations-details-status-btn'
            )
        };

        const state = {
            subjects: [],
            principalSubjects: [],
            subsidiarySubjects: [],

            records: [],
            filtered: [],

            page: 0,
            size: Number(el.pageSize.value) || 10,

            viewingRecord: null,
            editingInactive: false,
            busy: false,
            loadFailed: false,
            requestId: 0,
            confirmationResolver: null,
            previousFocus: null,
            appliedSearch: '',
            filterBusy: false
        };

        bindEvents();

        let initialLoaderToken = null;

        try {

            if (typeof window.showLoader === 'function') {
                initialLoaderToken = window.showLoader(
                    'Loading Course Combinations...'
                );
            }

            await loadReferenceData();

            await loadCombinations({
                inline: false
            });

        } catch (error) {

            state.loadFailed = true;

            showTableMessage(
                readError(
                    error,
                    'Unable to load Course Combinations.'
                )
            );

            notifyError(
                readError(
                    error,
                    'Unable to load Course Combinations.'
                )
            );

            el.add.disabled = true;

        } finally {

            if (
                initialLoaderToken != null &&
                typeof window.hideLoader === 'function'
            ) {
                window.hideLoader(initialLoaderToken);
            }
        }

        // ================================================
        // EVENTS
        // ================================================

        function bindEvents() {

            q('#course-combinations-confirm-submit').addEventListener('click', () => closeConfirmation(true));
            q('#course-combinations-confirm-cancel').addEventListener('click', () => closeConfirmation(false));
            q('#course-combinations-confirm-overlay').addEventListener('click', event => {
                if (event.target === q('#course-combinations-confirm-overlay')) closeConfirmation(false);
            });
            q('#course-combinations-confirm-overlay').addEventListener('keydown', event => {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    closeConfirmation(false);
                }
            });

            el.add.addEventListener('click', () => {

                if (state.busy) return;

                populateForm(null);
                showView('form');
            });

            el.refresh.addEventListener('click', () => {
                void refresh();
            });

            el.filterForm.addEventListener('submit', event => {
                event.preventDefault();
                if (state.busy || state.filterBusy) return;

                // Commit the text only when the Search button/form is submitted.
                state.appliedSearch = el.search.value.trim().toLocaleLowerCase();
                state.page = 0;
                void applyFilters();
            });

            el.reset.addEventListener('click', () => {
                if (state.busy || state.filterBusy) return;

                el.statusFilter.value = '';
                el.search.value = '';
                if (el.subsidiaryFilter) el.subsidiaryFilter.value = '';

                state.appliedSearch = '';
                state.page = 0;
                void applyFilters();
            });

            el.statusFilter.addEventListener('change', () => {
                if (state.busy || state.filterBusy) return;
                state.page = 0;
                void applyFilters();
            });

            el.subsidiaryFilter?.addEventListener('change', () => {
                if (state.busy || state.filterBusy) return;
                state.page = 0;
                void applyFilters();
            });

            el.pageSize.addEventListener('change', () => {

                if (state.busy || state.filterBusy) return;
                state.size = Number(el.pageSize.value) || 10;
                state.page = 0;

                renderTable();
            });

            el.prev.addEventListener('click', () => {

                if (!state.busy && !state.filterBusy && state.page > 0) {
                    state.page--;
                    renderTable();
                }
            });

            el.next.addEventListener('click', () => {

                if (!state.busy && !state.filterBusy && state.page + 1 < pageCount()) {
                    state.page++;
                    renderTable();
                }
            });

            el.formBack.addEventListener('click', () => {
                showView('table');
            });

            el.cancel.addEventListener('click', () => {
                showView('table');
            });

            el.form.addEventListener('submit', event => {

                event.preventDefault();

                void saveRecord();
            });

            [...el.principal, el.subsidiary].forEach(select => {

                select.addEventListener(
                    'change',
                    refreshSubjectOptions
                );
            });

            el.detailBack.addEventListener('click', () => {
                showView('table');
            });

            el.detailEdit.addEventListener('click', () => {

                if (!state.viewingRecord || state.busy) return;

                populateForm(state.viewingRecord);

                showView('form');
            });

            el.detailStatusBtn.addEventListener('click', () => {

                if (state.viewingRecord) {
                    void toggleStatus(state.viewingRecord);
                }
            });

            // Row click opens Details.

            el.body.addEventListener('click', event => {

                const toggle = event.target.closest(
                    '.course-combinations-status-toggle'
                );

                if (toggle) {
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                }

                const row = event.target.closest(
                    'tr[data-combination-id]'
                );

                if (!row || state.busy) return;

                const record = state.records.find(item =>
                    String(item.combinationId) ===
                    row.dataset.combinationId
                );

                if (record) {
                    viewRecord(record);
                }
            });

            el.body.addEventListener('keydown', event => {

                // The switch is an independent keyboard control; its Enter/Space
                // interaction must never activate the containing table row.
                if (event.target.closest('.course-combinations-status-toggle')) {
                    return;
                }

                const row = event.target.closest(
                    'tr[data-combination-id]'
                );

                if (
                    row &&
                    (event.key === 'Enter' || event.key === ' ')
                ) {

                    event.preventDefault();

                    if (state.busy) return;

                    const record = state.records.find(item =>
                        String(item.combinationId) ===
                        row.dataset.combinationId
                    );

                    if (record) {
                        viewRecord(record);
                    }
                }
            });

            // Status switch.

            el.body.addEventListener('click', event => {

                const toggle = event.target.closest(
                    '.course-combinations-status-toggle'
                );

                if (!toggle) return;

                const row = toggle.closest(
                    'tr[data-combination-id]'
                );

                const record = row && state.records.find(item =>
                    String(item.combinationId) ===
                    row.dataset.combinationId
                );

                if (record && !state.busy) {
                    void toggleStatus(record);
                }
            });
        }

        // ================================================
        // SUBJECT MASTER DATA
        // ================================================

        async function loadReferenceData() {

            /*
             * Subjects module is the master source.
             *
             * No frontend Senior Secondary level validation.
             * No Class Subjects API dependency.
             * Backend owns branch eligibility and subject validation.
             */

            const response = await apiGet(API.subjects);

            state.subjects = asArray(
                responseData(response)
            ).filter(item =>
                item.active !== false &&
                String(item.status || '').toUpperCase() !== 'INACTIVE'
            );

            const allowedPrincipalTypes = new Set([
                'CORE',
                'ELECTIVE',
                'OPTIONAL'
            ]);

            state.principalSubjects = state.subjects.filter(subject =>
                allowedPrincipalTypes.has(
                    String(subject.subjectType || '').toUpperCase()
                )
            );

            state.subsidiarySubjects = state.subjects.filter(
                subject =>
                    String(subject.subjectType || '').toUpperCase()
                    === 'SUBSIDIARY'
            );

            if (el.subsidiaryFilter) {

                fillOptions(
                    el.subsidiaryFilter,
                    state.subsidiarySubjects,
                    'All Subjects',
                    subject => subject.subjectId,
                    subject => subjectLabel(
                        subject.subjectCode,
                        subject.subjectName
                    )
                );
            }

            fillSubjectSelects();

            el.add.disabled = false;
        }

        // ================================================
        // COMBINATIONS
        // ================================================

        async function loadCombinations(options = {}) {

            const requestId = ++state.requestId;

            if (options.inline !== false) {
                showTableLoading(
                    'Loading Course Combinations...'
                );
            }

            try {

                const response = await apiGet(API.combinations);

                if (requestId !== state.requestId) return;

                state.records = asArray(
                    responseData(response)
                );

                state.loadFailed = false;
                state.page = 0;

                // Wait for filtering and rendering to finish. This is also
                // required after Save, while the save operation still holds
                // the busy lock.
                await applyFilters({ force: true });

            } catch (error) {

                if (requestId !== state.requestId) return;

                state.records = [];
                state.filtered = [];
                state.loadFailed = true;

                showTableMessage(
                    readError(
                        error,
                        'Unable to load Course Combinations.'
                    )
                );

                throw error;
            }
        }

        async function refresh() {

            if (state.busy) return;

            el.refresh.disabled = true;

            let token = null;

            try {

                if (typeof window.showLoader === 'function') {
                    token = window.showLoader(
                        'Refreshing Course Combinations...'
                    );
                }

                await loadReferenceData();

                await loadCombinations({
                    inline: false
                });

            } catch (error) {

                notifyError(
                    readError(
                        error,
                        'Unable to refresh Course Combinations.'
                    )
                );

            } finally {

                if (
                    token != null &&
                    typeof window.hideLoader === 'function'
                ) {
                    window.hideLoader(token);
                }

                el.refresh.disabled = false;
            }
        }

        // ================================================
        // FILTERS
        // ================================================

        async function applyFilters(options = {}) {

            // A successful save must be able to refresh the table before the
            // save operation releases its busy lock. Ordinary user filter
            // actions remain blocked while another operation is in progress.
            if (state.filterBusy || (state.busy && options.force !== true)) return;

            const status = el.statusFilter.value;
            const search = state.appliedSearch;
            const subsidiaryId = el.subsidiaryFilter
                ? el.subsidiaryFilter.value
                : '';

            setFilterBusy(true);
            showTableLoading('Applying filters...');

            // Keep the existing local filtering logic. The short loading interval
            // allows the ERP table-loading state to be visible before rows render.
            await new Promise(resolve => window.setTimeout(resolve, 180));

            try {
                state.filtered = state.records.filter(record => {
                    const recordStatus = record.active === false ? 'INACTIVE' : 'ACTIVE';
                    const text = `
                        ${record.combinationCode || ''}
                        ${record.combinationName || ''}
                        ${record.principalSubject1Name || ''}
                        ${record.principalSubject2Name || ''}
                        ${record.principalSubject3Name || ''}
                        ${record.subsidiarySubjectName || ''}
                    `.toLocaleLowerCase();

                    return (
                        (!status || recordStatus === status) &&
                        (!search || text.includes(search)) &&
                        (!subsidiaryId || String(record.subsidiarySubjectId) === subsidiaryId)
                    );
                });

                if (state.page >= pageCount()) {
                    state.page = Math.max(pageCount() - 1, 0);
                }

                renderTable();
            } finally {
                setFilterBusy(false);
            }
        }

        function setFilterBusy(busy) {
            state.filterBusy = Boolean(busy);
            syncControlStates();
        }

        // ================================================
        // TABLE
        // ================================================

        function renderTable() {

            el.body.replaceChildren();

            if (!state.filtered.length) {

                showTableMessage(
                    state.loadFailed
                        ? 'Combinations could not be loaded. Select Refresh to try again.'
                        : state.records.length
                            ? 'No combinations match the selected filters.'
                            : 'No Course Combinations configured.'
                );

                return;
            }

            const start = state.page * state.size;

            state.filtered
                .slice(start, start + state.size)
                .forEach(record => {

                    const fragment =
                        el.template.content.cloneNode(true);

                    const row = fragment.querySelector('tr');

                    row.dataset.combinationId =
                        String(record.combinationId);

                    row.tabIndex = 0;
                    row.setAttribute('role', 'button');

                    row.setAttribute(
                        'aria-label',
                        `View ${record.combinationName || 'course combination'} details`
                    );

                    setText(
                        row,
                        '.col-name strong',
                        record.combinationName
                    );

                    setText(
                        row,
                        '.col-principal-1',
                        record.principalSubject1Name
                    );

                    setText(
                        row,
                        '.col-principal-2',
                        record.principalSubject2Name
                    );

                    setText(
                        row,
                        '.col-principal-3',
                        record.principalSubject3Name
                    );

                    setText(
                        row,
                        '.col-subsidiary',
                        record.subsidiarySubjectName
                    );

                    const active = record.active !== false;

                    const toggle = row.querySelector(
                        '.course-combinations-status-toggle'
                    );

                    // The checkbox's checked property controls the visual ON/OFF state.
                    // The template's default attribute must never override the API value.
                    toggle.checked = active;

                    toggle.setAttribute(
                        'aria-checked',
                        String(active)
                    );

                    toggle.setAttribute(
                        'aria-label',
                        `${active ? 'Deactivate' : 'Activate'} ${record.combinationName || 'combination'}`
                    );

                    toggle.classList.toggle(
                        'is-active',
                        active
                    );

                    const label = toggle.querySelector(
                        '.course-combinations-toggle-label'
                    );

                    if (label) {
                        label.textContent = active ? 'ON' : 'OFF';
                    }

                    el.body.appendChild(fragment);
                });

            updatePager();
        }

        // ================================================
        // DETAILS
        // ================================================

        function viewRecord(record) {

            if (state.busy) return;

            state.viewingRecord = record;

            setText(
                root,
                '#course-combinations-detail-name',
                record.combinationName
            );

            setText(
                root,
                '#course-combinations-detail-status',
                record.active === false ? 'Inactive' : 'Active'
            );

            setText(
                root,
                '#course-combinations-detail-principal-1',
                subjectLabel(
                    record.principalSubject1Code,
                    record.principalSubject1Name
                )
            );

            setText(
                root,
                '#course-combinations-detail-principal-2',
                subjectLabel(
                    record.principalSubject2Code,
                    record.principalSubject2Name
                )
            );

            setText(
                root,
                '#course-combinations-detail-principal-3',
                subjectLabel(
                    record.principalSubject3Code,
                    record.principalSubject3Name
                )
            );

            setText(
                root,
                '#course-combinations-detail-subsidiary',
                subjectLabel(
                    record.subsidiarySubjectCode,
                    record.subsidiarySubjectName
                )
            );

            el.detailStatusBtn.textContent =
                record.active === false
                    ? 'Activate'
                    : 'Deactivate';

            // Inactive combinations remain editable for their name.
            // Their code and subject structure are locked in the form.
            el.detailEdit.disabled = state.busy;

            showView('details');
        }

        // ================================================
        // FORM
        // ================================================

        function populateForm(record) {

            clearFormError();

            el.form.reset();

            state.editingInactive = Boolean(record && record.active === false);

            el.recordId.value = record
                ? String(record.combinationId)
                : '';

            q('#course-combinations-form-title').textContent =
                record
                    ? 'Edit Course Combination'
                    : 'Add Course Combination';

            el.code.value = record?.combinationCode || '';
            el.name.value = record?.combinationName || '';

            const principalValues = record
                ? [
                    record.principalSubject1Id,
                    record.principalSubject2Id,
                    record.principalSubject3Id
                ].map(String)
                : [];

            const subsidiaryValue = record
                ? String(record.subsidiarySubjectId)
                : '';

            fillSubjectSelects(
                principalValues,
                subsidiaryValue
            );

            syncControlStates();
        }

        function fillSubjectSelects(
            principalValues = [],
            subsidiaryValue = ''
        ) {

            const allValues = [
                ...principalValues,
                subsidiaryValue
            ];

            el.principal.forEach((select, index) => {

                const others = new Set(
                    allValues.filter(
                        (value, otherIndex) =>
                            value && otherIndex !== index
                    )
                );

                const available =
                    state.principalSubjects.filter(subject =>
                        !others.has(String(subject.subjectId)) ||
                        String(subject.subjectId) ===
                        String(principalValues[index])
                    );

                fillOptions(
                    select,
                    available,
                    'Select Subject',
                    subject => subject.subjectId,
                    subject => subjectLabel(
                        subject.subjectCode,
                        subject.subjectName
                    )
                );

                select.value = principalValues[index] || '';
            });

            const selectedPrincipal = new Set(
                principalValues.filter(Boolean)
            );

            const availableSubsidiaries =
                state.subsidiarySubjects.filter(subject =>
                    !selectedPrincipal.has(String(subject.subjectId)) ||
                    String(subject.subjectId) === String(subsidiaryValue)
                );

            fillOptions(
                el.subsidiary,
                availableSubsidiaries,
                'Select Subsidiary Subject',
                subject => subject.subjectId,
                subject => subjectLabel(
                    subject.subjectCode,
                    subject.subjectName
                )
            );

            el.subsidiary.value = subsidiaryValue || '';
        }

        function refreshSubjectOptions() {

            const principalValues = el.principal.map(
                select => select.value
            );

            fillSubjectSelects(
                principalValues,
                el.subsidiary.value
            );
        }

        // ================================================
        // SAVE
        // ================================================

        async function saveRecord() {

            if (state.busy) return;

            clearFormError();

            const principalIds = el.principal.map(
                select => Number(select.value)
            );

            const subsidiaryId = Number(el.subsidiary.value);

            const code = el.code.value.trim().toUpperCase();
            const name = el.name.value.trim();

            const payload = {
                combinationCode: code,
                combinationName: name,

                principalSubject1Id: principalIds[0],
                principalSubject2Id: principalIds[1],
                principalSubject3Id: principalIds[2],

                subsidiarySubjectId: subsidiaryId
            };

            state.busy = true;

            setBusy(true);

            let token = null;

            try {

                if (typeof window.showLoader === 'function') {
                    token = window.showLoader(
                        el.recordId.value
                            ? 'Updating Course Combination...'
                            : 'Saving Course Combination...'
                    );
                }

                const id = el.recordId.value;

                const response = id
                    ? await apiPut(
                        `${API.combinations}/${encodeURIComponent(id)}`,
                        payload,
                        { silent: true }
                    )
                    : await apiPost(
                        API.combinations,
                        payload,
                        { silent: true }
                    );

                notifySuccess(
                    response?.message ||
                    (
                        id
                            ? 'Course Combination updated successfully.'
                            : 'Course Combination created successfully.'
                    )
                );

                state.viewingRecord = null;

                showView('table');

                await loadCombinations({
                    inline: false
                });

            } catch (error) {

                const message = readError(
                    error,
                    'Unable to save Course Combination.'
                );

                showFormError(message);
                notifyError(message);

            } finally {

                if (
                    token != null &&
                    typeof window.hideLoader === 'function'
                ) {
                    window.hideLoader(token);
                }

                state.busy = false;

                setBusy(false);
            }
        }

        // ================================================
        // CUSTOM CONFIRMATION (existing ERP modal pattern)
        // ================================================

        function confirmAction(options = {}) {
            const overlay = q('#course-combinations-confirm-overlay');
            const dialog = q('#course-combinations-confirm-dialog');
            const titleNode = q('#course-combinations-confirm-title');
            const messageNode = q('#course-combinations-confirm-message');
            const submit = q('#course-combinations-confirm-submit');
            const cancel = q('#course-combinations-confirm-cancel');

            if (!overlay || !dialog || !titleNode || !messageNode || !submit || !cancel) {
                console.error('Course Combinations confirmation modal is missing.');
                notifyError('Confirmation dialog is unavailable. Please refresh the page and try again.');
                return Promise.resolve(false);
            }
            if (state.confirmationResolver) return Promise.resolve(false);

            titleNode.textContent = options.title || 'Confirm Action';
            messageNode.textContent = options.message || 'Please confirm this action.';
            submit.textContent = options.confirmText || 'Confirm';
            cancel.textContent = options.cancelText || 'Cancel';
            state.previousFocus = document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;

            overlay.classList.add('is-visible');
            overlay.setAttribute('aria-hidden', 'false');
            document.body.classList.add('modal-open');
            window.requestAnimationFrame(() => dialog.focus());

            return new Promise(resolve => {
                state.confirmationResolver = value => resolve(Boolean(value));
            });
        }

        function closeConfirmation(accepted) {
            if (!state.confirmationResolver) return;

            const overlay = q('#course-combinations-confirm-overlay');
            overlay?.classList.remove('is-visible');
            overlay?.setAttribute('aria-hidden', 'true');
            document.body.classList.remove('modal-open');

            const resolver = state.confirmationResolver;
            state.confirmationResolver = null;

            window.setTimeout(() => {
                if (state.previousFocus?.isConnected) state.previousFocus.focus();
                state.previousFocus = null;
                resolver(Boolean(accepted));
            }, 180);
        }

        // ================================================
        // STATUS
        // ================================================

        async function toggleStatus(record) {

            if (state.busy) return;

            const activate = record.active === false;

            const confirmed = await confirmAction({
                title: `${activate ? 'Activate' : 'Deactivate'} Combination?`,
                message: `Are you sure you want to ${activate ? 'activate' : 'deactivate'} ${record.combinationName || 'this combination'}?`,
                confirmText: activate ? 'Activate' : 'Deactivate'
            });

            if (!confirmed) return;

            state.busy = true;

            setBusy(true);

            let token = null;

            try {

                if (typeof window.showLoader === 'function') {
                    token = window.showLoader(
                        `${activate ? 'Activating' : 'Deactivating'} Course Combination...`
                    );
                }

                const response = await apiPatch(
                    `${API.combinations}/${encodeURIComponent(record.combinationId)}/${activate ? 'activate' : 'deactivate'}`,
                    {},
                    { silent: true }
                );

                // The server has confirmed the status change. Update the
                // existing in-memory record now so the switch reflects the
                // saved state immediately, without waiting for a follow-up GET
                // that could return a stale/cached list response.
                const updatedRecord = state.records.find(item =>
                    String(item.combinationId) === String(record.combinationId)
                );

                if (updatedRecord) {
                    updatedRecord.active = activate;
                }

                // Keep the record used by the Details view in sync as well.
                if (
                    state.viewingRecord &&
                    String(state.viewingRecord.combinationId) === String(record.combinationId)
                ) {
                    state.viewingRecord.active = activate;
                }

                // state.filtered contains references to state.records, so
                // rendering it updates the switch while preserving filters,
                // search, pagination and the current list data.
                state.viewingRecord = null;
                showView('table');
                renderTable();

                notifySuccess(
                    response?.message ||
                    (
                        activate
                            ? 'Course Combination activated successfully.'
                            : 'Course Combination deactivated successfully.'
                    )
                );

            } catch (error) {

                notifyError(
                    readError(
                        error,
                        `Unable to ${activate ? 'activate' : 'deactivate'} Course Combination.`
                    )
                );

            } finally {

                if (
                    token != null &&
                    typeof window.hideLoader === 'function'
                ) {
                    window.hideLoader(token);
                }

                state.busy = false;

                setBusy(false);
            }
        }

        // ================================================
        // UI STATE
        // ================================================

        function setBusy(busy) {

            el.add.disabled = busy;
            el.refresh.disabled = busy;

            el.save.disabled = busy;
            el.cancel.disabled = busy;
            el.formBack.disabled = busy;
            el.detailStatusBtn.disabled = busy;

            el.detailEdit.disabled = busy;

            el.body.querySelectorAll(
                '.course-combinations-status-toggle'
            ).forEach(toggle => {
                toggle.disabled = busy;
            });

            el.name.disabled = busy;

            syncControlStates();

            root.setAttribute(
                'aria-busy',
                String(busy)
            );
        }

        function syncControlStates() {
            const locked = state.busy || state.filterBusy;

            if (el.searchButton) el.searchButton.disabled = locked;
            if (el.reset) el.reset.disabled = locked;
            if (el.statusFilter) el.statusFilter.disabled = locked;
            if (el.subsidiaryFilter) el.subsidiaryFilter.disabled = locked;
            if (el.search) el.search.disabled = locked;
            if (el.pageSize) el.pageSize.disabled = locked;
            if (el.prev) {
                el.prev.disabled = locked || state.page <= 0 || !state.filtered.length;
            }
            if (el.next) {
                el.next.disabled = locked || state.page + 1 >= pageCount() || !state.filtered.length;
            }

            const inactiveEditLock = state.editingInactive;
            el.code.disabled = locked || inactiveEditLock;
            el.principal.forEach(select => {
                select.disabled = locked || inactiveEditLock;
            });
            el.subsidiary.disabled = locked || inactiveEditLock;
            el.name.disabled = state.busy;
        }

        function showView(view) {

            el.tableView.classList.toggle(
                'hidden',
                view !== 'table'
            );

            el.formView.classList.toggle(
                'hidden',
                view !== 'form'
            );

            el.detailsView.classList.toggle(
                'hidden',
                view !== 'details'
            );

            window.scrollTo({
                top: 0,
                behavior: 'smooth'
            });

            if (view === 'form') {
                window.setTimeout(
                    () => el.name.focus(),
                    0
                );
            }
        }

        // ================================================
        // TABLE MESSAGES / PAGINATION
        // ================================================

        function showTableLoading(message) {

            if (
                typeof window.renderFetchingMessage === 'function'
            ) {
                window.renderFetchingMessage(
                    el.body,
                    6,
                    message
                );
            } else {
                showTableMessage(message);
            }
        }

        function showTableMessage(message) {

            el.body.replaceChildren();

            const row = document.createElement('tr');
            const cell = document.createElement('td');

            cell.colSpan = 6;
            cell.className = 'text-center text-muted p-4';
            cell.textContent = message;

            row.appendChild(cell);

            el.body.appendChild(row);

            updatePager();
        }

        function updatePager() {

            const pages = pageCount();

            el.pageInfo.textContent = state.filtered.length
                ? `Showing page ${state.page + 1} of ${pages} (${state.filtered.length} combinations)`
                : 'No records';

            el.prev.disabled =
                state.page <= 0 || !state.filtered.length;

            el.next.disabled =
                state.page + 1 >= pages || !state.filtered.length;
        }

        function pageCount() {

            return Math.max(
                1,
                Math.ceil(
                    state.filtered.length /
                    Math.max(1, state.size)
                )
            );
        }

        // ================================================
        // HELPERS
        // ================================================

        function fillOptions(
            select,
            records,
            placeholder,
            valueOf,
            labelOf
        ) {

            const previous = select.value;

            select.replaceChildren(
                new Option(placeholder, '')
            );

            records.forEach(record => {

                const value = valueOf(record);
                const label = labelOf(record);

                if (value != null && label != null) {
                    select.add(
                        new Option(
                            String(label),
                            String(value)
                        )
                    );
                }
            });

            if (
                previous &&
                [...select.options].some(option =>
                    option.value === previous
                )
            ) {
                select.value = previous;
            }
        }

        function setText(container, selector, value) {

            const target = container.querySelector(selector);

            if (target) {
                target.textContent =
                    value == null || value === ''
                        ? '—'
                        : String(value);
            }
        }

        function subjectLabel(code, name) {

            return [code, name]
                .filter(Boolean)
                .join(' — ') || '—';
        }

        function clearFormError() {

            el.formError.classList.add('hidden');
            el.formErrorText.textContent = '';
        }

        function showFormError(message) {

            el.formErrorText.textContent = message;
            el.formError.classList.remove('hidden');
        }

        function asArray(value) {

            if (Array.isArray(value)) return value;

            if (Array.isArray(value?.content)) {
                return value.content;
            }

            return [];
        }

        function responseData(response) {

            return response &&
            Object.prototype.hasOwnProperty.call(response, 'data')
                ? response.data
                : response;
        }

        function readError(error, fallback) {

            return error?.data?.message ||
                error?.message ||
                fallback;
        }

        function notifySuccess(message) {

            if (typeof showSuccessMessage === 'function') {
                showSuccessMessage(message);
            } else {
                console.info(message);
            }
        }

        function notifyError(message) {

            if (typeof showErrorMessage === 'function') {
                showErrorMessage(message);
            } else {
                console.error(message);
            }
        }
    }
})();