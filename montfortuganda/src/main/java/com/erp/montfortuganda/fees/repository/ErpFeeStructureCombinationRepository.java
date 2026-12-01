package com.erp.montfortuganda.fees.repository;

import com.erp.montfortuganda.fees.entity.ErpFeeStructureCombination;
import com.erp.montfortuganda.fees.entity.ErpFeeStructureCombinationId;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ErpFeeStructureCombinationRepository
        extends JpaRepository<ErpFeeStructureCombination, ErpFeeStructureCombinationId> {

    List<ErpFeeStructureCombination> findAllByFeeStructure_FeeStructureIdOrderByCombination_CombinationCodeAsc(
            Long feeStructureId);

    boolean existsByFeeStructure_FeeStructureIdAndCombination_CombinationId(
            Long feeStructureId, Long combinationId);
}
