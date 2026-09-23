package com.odrcom.residencia.core.port;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.repository.CrudRepository;

import com.odrcom.residencia.core.domain.Sector;

public interface SectorRepository extends CrudRepository<Sector, UUID> {
  List<Sector> findByEnabledTrueOrderByNameAsc();

  Optional<Sector> findByName(String name);
}
