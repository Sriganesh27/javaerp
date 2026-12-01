package com.erp.montfortuganda.fees.entity;

import com.erp.montfortuganda.school.entity.ErpALevelCombination;
import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.MapsId;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Index;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.io.Serial;
import java.io.Serializable;
import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "erp_fee_structure_combinations",
        indexes = @Index(name = "idx_fee_structure_combinations_combination", columnList = "combination_id"))
public class ErpFeeStructureCombination implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @EmbeddedId
    private ErpFeeStructureCombinationId id;

    @MapsId("feeStructureId")
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "fee_structure_id", nullable = false,
            foreignKey = @ForeignKey(name = "fk_fee_structure_combinations_fee"))
    private ErpFeeStructure feeStructure;

    @MapsId("combinationId")
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "combination_id", nullable = false,
            foreignKey = @ForeignKey(name = "fk_fee_structure_combinations_combination"))
    private ErpALevelCombination combination;

    @Column(name = "created_by")
    private Long createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_by")
    private Long updatedBy;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    private void onCreate() {
        LocalDateTime now = LocalDateTime.now();
        if (createdAt == null) {
            createdAt = now;
        }
        if (updatedAt == null) {
            updatedAt = now;
        }
        if (feeStructure != null && combination != null
                && (id == null || id.getFeeStructureId() == null || id.getCombinationId() == null)) {
            id = new ErpFeeStructureCombinationId(
                    feeStructure.getFeeStructureId(), combination.getCombinationId());
        }
    }

    @PreUpdate
    private void onUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
