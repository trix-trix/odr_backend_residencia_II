package com.odrcom.residencia.core.port;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.repository.CrudRepository;

import com.odrcom.residencia.core.domain.Category;

public interface CategoryRepository extends CrudRepository<Category, UUID> {
  /** What intake may offer; disabled categories stay readable on old tickets. */
  List<Category> findByEnabledTrueOrderByNameAsc();

  Optional<Category> findByName(String name);
}
