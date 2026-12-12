package com.erp.montfortuganda.admission.service;

import com.erp.montfortuganda.admission.entity.ErpApplication;
import com.erp.montfortuganda.admission.repository.ErpApplicationRepository;
import com.erp.montfortuganda.exception.ResourceNotFoundException;
import com.erp.montfortuganda.school.entity.Branch;
import com.erp.montfortuganda.school.entity.ErpALevelCombination;
import com.erp.montfortuganda.student.entity.ErpStudentALevelSelection;
import com.erp.montfortuganda.student.repository.ErpStudentALevelSelectionRepository;
import com.erp.montfortuganda.student.bulkimport.reference.StudentEducationClassNormalizer;
import com.erp.montfortuganda.school.service.FileStorageService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/**
 * Receipt-specific public application data and branding.
 *
 * <p>The caller must supply only the application ID recovered from the
 * already-verified public HTTP session. No application number, branch ID,
 * private logo path, or filesystem path is accepted from the browser.</p>
 */
@Service
@Transactional(readOnly = true)
public class PublicApplicationReceiptService {

    private final PublicApplicationService publicApplicationService;
    private final ErpApplicationRepository applicationRepository;
    private final ErpStudentALevelSelectionRepository aLevelSelectionRepository;
    private final FileStorageService fileStorageService;
    private final Path publicStorageRoot;

    public PublicApplicationReceiptService(
            PublicApplicationService publicApplicationService,
            ErpApplicationRepository applicationRepository,
            ErpStudentALevelSelectionRepository aLevelSelectionRepository,
            FileStorageService fileStorageService,
            @Value("${erp.storage.location:uploads}")
            String publicStorageLocation
    ) {
        this.publicApplicationService = publicApplicationService;
        this.applicationRepository = applicationRepository;
        this.aLevelSelectionRepository = aLevelSelectionRepository;
        this.fileStorageService = fileStorageService;
        this.publicStorageRoot =
                Path.of(publicStorageLocation)
                        .toAbsolutePath()
                        .normalize();
    }

    /**
     * Returns the existing printable application details enriched with the
     * latest authoritative admission-workflow state.
     */
    public Map<String, Object> getReceiptDetails(
            Long applicationId
    ) {
        ErpApplication application =
                findApplication(applicationId);

        Map<String, Object> existingResponse =
                publicApplicationService
                        .getApplicationDetails(applicationId);

        if (!Boolean.TRUE.equals(
                existingResponse.get("success")
        )) {
            return existingResponse;
        }

        Map<String, Object> receiptData =
                copyData(existingResponse.get("data"));

        String educationLevel = String.valueOf(
                receiptData.getOrDefault("level", "")
        );
        String classCode = String.valueOf(
                receiptData.getOrDefault("class_code", "")
        );
        String normalizedLevel = normalizeEducationLevel(educationLevel);
        String normalizedClass = normalizeClass(classCode, normalizedLevel);
        boolean validLevelClassPair =
                StudentEducationClassNormalizer.classBelongsToLevel(
                        normalizedLevel,
                        normalizedClass
                );

        // These flags are the backend's authoritative display decisions.
        // The frontend must render them without re-evaluating education rules.
        receiptData.put("show_school_day_type", false);
        receiptData.put("school_day_type", null);
        receiptData.put("show_a_level_combination", false);
        receiptData.put("a_level_combination_code", null);
        receiptData.put("a_level_combination_name", null);
        receiptData.put("a_level_principal_subject_1", null);
        receiptData.put("a_level_principal_subject_2", null);
        receiptData.put("a_level_principal_subject_3", null);
        receiptData.put("a_level_subsidiary_subject", null);
        receiptData.put("a_level_selection_status", null);

        // School Day Type is applicable only to a valid Nursery/class pair.
        if (validLevelClassPair
                && StudentEducationClassNormalizer.LEVEL_NURSERY.equals(normalizedLevel)) {
            receiptData.put("show_school_day_type", true);
            receiptData.put(
                    "school_day_type",
                    StringUtils.hasText(application.getSchoolDayType())
                            ? application.getSchoolDayType()
                            : "FULL_DAY"
            );
        }

        // A' Level combinations are applicable only to valid S5/S6 classes.
        if (validLevelClassPair
                && StudentEducationClassNormalizer.LEVEL_SENIOR_SECONDARY.equals(normalizedLevel)) {
            addALevelCombinationDetails(receiptData, application);
        }

        // Guardian visibility is determined from all meaningful stored fields,
        // independently of the selected primary contact type.
        receiptData.put(
                "guardian_details_available",
                hasGuardianDetails(receiptData)
        );
        receiptData.put(
                "application_status",
                enumName(application.getApplicationStatus())
        );
        receiptData.put(
                "current_stage",
                enumName(application.getCurrentStage())
        );
        receiptData.put(
                "verification_status",
                enumName(application.getVerificationStatus())
        );
        receiptData.put(
                "document_status",
                enumName(application.getDocumentStatus())
        );
        receiptData.put(
                "test_status",
                enumName(application.getTestStatus())
        );
        receiptData.put(
                "fee_decision_status",
                enumName(application.getFeeDecisionStatus())
        );
        receiptData.put(
                "scholarship_workflow_status",
                application.getScholarshipStatus()
        );
        receiptData.put(
                "payment_status",
                enumName(application.getPaymentStatus())
        );
        receiptData.put(
                "admission_status",
                enumName(application.getAdmissionStatus())
        );
        receiptData.put(
                "workflow_locked",
                Boolean.TRUE.equals(
                        application.getWorkflowLocked()
                )
        );

        /*
         * The receipt should communicate the actual current process step.
         * Keep the legacy status field for compatibility, but expose a
         * dedicated receipt_status that prefers the workflow stage.
         */
        receiptData.put(
                "receipt_status",
                application.getCurrentStage() != null
                        ? application.getCurrentStage().name()
                        : enumName(
                                application.getApplicationStatus()
                        )
        );

        Branch branch = application.getBranch();

        receiptData.put(
                "school_logo_available",
                branch != null
                        && StringUtils.hasText(
                        branch.getBranchLogoUrl()
                )
        );

        receiptData.put(
                "applicant_photo_available",
                StringUtils.hasText(
                        application.getPhotoPath()
                )
        );

        Map<String, Object> response =
                new LinkedHashMap<>();

        response.put("success", true);
        response.put("data", receiptData);

        return response;
    }

    private String normalizeEducationLevel(String levelName) {
        if (!StringUtils.hasText(levelName)) {
            return null;
        }

        try {
            // Public application labels may include a descriptive suffix such
            // as "(A' Level)"; the canonical level is the prefix.
            String canonicalLabel = levelName.replaceFirst(
                    "\\s*\\([^)]*\\)\\s*$",
                    ""
            ).trim();
            return StudentEducationClassNormalizer.normalizeLevel(canonicalLabel);
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    private String normalizeClass(
            String classCode,
            String normalizedLevel
    ) {
        if (!StringUtils.hasText(classCode)
                || !StringUtils.hasText(normalizedLevel)) {
            return null;
        }

        try {
            return StudentEducationClassNormalizer.normalizeClass(
                    classCode,
                    normalizedLevel
            );
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    /**
     * Returns true when at least one meaningful guardian field is populated.
     * This intentionally does not depend on primary_contact_type.
     */
    private boolean hasGuardianDetails(Map<String, Object> receiptData) {
        String[] guardianTextFields = {
                "guardian_name",
                "guardian_relation",
                "guardian_contact",
                "guardian_email",
                "guardian_occupation",
                "guardian_education",
                "guardian_location"
        };

        for (String field : guardianTextFields) {
            Object value = receiptData.get(field);
            if (value != null && StringUtils.hasText(value.toString())) {
                return true;
            }
        }

        return receiptData.get("guardian_age") != null;
    }

    /**
     * Adds the current application selection for its exact branch, academic
     * year and class. PENDING and CONFIRMED are both printable statuses.
     */
    private void addALevelCombinationDetails(
            Map<String, Object> receiptData,
            ErpApplication application
    ) {
        if (application.getBranch() == null
                || application.getAcademicYearId() == null
                || application.getBranchClassId() == null) {
            return;
        }

        Integer applicationBranchId =
                application.getBranch().getBranchId();
        if (applicationBranchId == null) {
            return;
        }

        aLevelSelectionRepository
                .findFirstByApplication_ApplicationIdAndAcademicYear_AcademicYearIdAndSchoolClass_ClassIdAndStatusInOrderByCreatedAtDesc(
                        application.getApplicationId(),
                        application.getAcademicYearId(),
                        application.getBranchClassId(),
                        ErpStudentALevelSelectionRepository.CURRENT_STATUSES
                )
                .filter(selection -> selection.getBranch() != null
                        && Objects.equals(
                                selection.getBranch().getBranchId(),
                                applicationBranchId
                        ))
                .ifPresent(selection -> {
                    ErpALevelCombination combination =
                            selection.getCombination();

                    if (combination == null) {
                        return;
                    }

                    receiptData.put("show_a_level_combination", true);
                    receiptData.put(
                            "a_level_combination_code",
                            safeValue(combination.getCombinationCode())
                    );
                    receiptData.put(
                            "a_level_combination_name",
                            safeValue(combination.getCombinationName())
                    );
                    receiptData.put(
                            "a_level_principal_subject_1",
                            subjectName(combination.getPrincipalSubject1())
                    );
                    receiptData.put(
                            "a_level_principal_subject_2",
                            subjectName(combination.getPrincipalSubject2())
                    );
                    receiptData.put(
                            "a_level_principal_subject_3",
                            subjectName(combination.getPrincipalSubject3())
                    );
                    receiptData.put(
                            "a_level_subsidiary_subject",
                            subjectName(combination.getSubsidiarySubject())
                    );
                    receiptData.put(
                            "a_level_selection_status",
                            enumName(selection.getStatus())
                    );
                });
    }

    private String subjectName(
            com.erp.montfortuganda.school.entity.ErpSubject subject
    ) {
        return subject == null
                ? ""
                : safeValue(subject.getSubjectName());
    }

    private String safeValue(String value) {
        return value == null ? "" : value;
    }

    /**
     * Loads the selected application's Branch logo from secure private
     * Branch/Admin storage without exposing its stored path.
     */
    public PublicReceiptLogoResource loadSchoolLogo(
            Long applicationId
    ) {
        ErpApplication application =
                findApplication(applicationId);

        Branch branch =
                application.getBranch();

        if (branch == null
                || !StringUtils.hasText(
                branch.getBranchLogoUrl()
        )) {
            throw new ResourceNotFoundException(
                    "The selected school logo is not available."
            );
        }

        String relativeLogoPath =
                branch.getBranchLogoUrl()
                        .trim();

        Resource resource;

        try {
            resource =
                    fileStorageService.loadPrivateFile(
                            relativeLogoPath
                    );
        } catch (RuntimeException exception) {
            throw new ResourceNotFoundException(
                    "The selected school logo is not available."
            );
        }

        String contentType =
                fileStorageService.detectContentType(
                        relativeLogoPath
                );

        if (!StringUtils.hasText(contentType)
                || !contentType
                .toLowerCase(Locale.ROOT)
                .startsWith("image/")) {
            throw new ResourceNotFoundException(
                    "The selected school logo is not a valid image."
            );
        }

        String fileName =
                Path.of(relativeLogoPath)
                        .getFileName()
                        .toString();

        return new PublicReceiptLogoResource(
                resource,
                contentType,
                fileName
        );
    }

    /**
     * Loads the selected applicant's passport/photo from the configured
     * public application storage without exposing the stored filesystem path.
     */
    public PublicReceiptPhotoResource loadApplicantPhoto(
            Long applicationId
    ) {
        ErpApplication application =
                findApplication(applicationId);

        String storedPhotoPath =
                application.getPhotoPath();

        if (!StringUtils.hasText(storedPhotoPath)) {
            throw new ResourceNotFoundException(
                    "Applicant photo is not available."
            );
        }

        String relativePath =
                storedPhotoPath.trim()
                        .replace('\\', '/');

        while (relativePath.startsWith("/")) {
            relativePath =
                    relativePath.substring(1);
        }

        /*
         * Existing DB values are stored as:
         * /uploads/applications/<branch>/<application>/<file>
         *
         * erp.storage.location already points at the physical uploads root,
         * so strip only the logical "uploads/" prefix before resolving.
         */
        if (relativePath.startsWith("uploads/")) {
            relativePath =
                    relativePath.substring(
                            "uploads/".length()
                    );
        }

        if (!StringUtils.hasText(relativePath)) {
            throw new ResourceNotFoundException(
                    "Applicant photo is not available."
            );
        }

        Path photoPath =
                publicStorageRoot
                        .resolve(relativePath)
                        .normalize();

        if (!photoPath.startsWith(publicStorageRoot)) {
            throw new ResourceNotFoundException(
                    "Applicant photo is not available."
            );
        }

        try {
            if (!Files.exists(photoPath)
                    || !Files.isRegularFile(photoPath)
                    || !Files.isReadable(photoPath)) {
                throw new ResourceNotFoundException(
                        "Applicant photo is not available."
                );
            }

            String contentType =
                    Files.probeContentType(photoPath);

            if (!StringUtils.hasText(contentType)
                    || !contentType
                    .toLowerCase(Locale.ROOT)
                    .startsWith("image/")) {
                throw new ResourceNotFoundException(
                        "Applicant photo is not a valid image."
                );
            }

            Resource resource =
                    new UrlResource(
                            photoPath.toUri()
                    );

            if (!resource.exists()
                    || !resource.isReadable()) {
                throw new ResourceNotFoundException(
                        "Applicant photo is not available."
                );
            }

            return new PublicReceiptPhotoResource(
                    resource,
                    contentType,
                    photoPath
                            .getFileName()
                            .toString()
            );

        } catch (ResourceNotFoundException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new ResourceNotFoundException(
                    "Applicant photo is not available."
            );
        }
    }

    private ErpApplication findApplication(
            Long applicationId
    ) {
        if (applicationId == null
                || applicationId <= 0) {
            throw new ResourceNotFoundException(
                    "Application was not found."
            );
        }

        return applicationRepository
                .findById(applicationId)
                .filter(application ->
                        application.getStatus() == null
                                || application.getStatus() == 1
                )
                .orElseThrow(
                        () -> new ResourceNotFoundException(
                                "Application was not found."
                        )
                );
    }

    private Map<String, Object> copyData(
            Object value
    ) {
        Map<String, Object> copy =
                new LinkedHashMap<>();

        if (!(value instanceof Map<?, ?> source)) {
            return copy;
        }

        source.forEach((key, item) -> {
            if (key != null) {
                copy.put(
                        String.valueOf(key),
                        item
                );
            }
        });

        return copy;
    }

    private String enumName(
            Enum<?> value
    ) {
        return value == null
                ? ""
                : value.name();
    }

    public record PublicReceiptLogoResource(
            Resource resource,
            String contentType,
            String fileName
    ) {
    }

    public record PublicReceiptPhotoResource(
            Resource resource,
            String contentType,
            String fileName
    ) {
    }
}
