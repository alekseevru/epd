import unittest
from datetime import datetime
import xml.etree.ElementTree as ET

from container_types import container_iso_from_ttn, container_tare_from_ttn, transport_mode_from_ttn
from server_generator import Generator


class ContainerTypesTests(unittest.TestCase):
    def test_rehc_is_converted_to_four_character_iso_in_forwarding_xml(self):
        party = {"name": 'ООО "Тест"', "inn": "7700000000", "kpp": "770001001", "address": "г. Москва"}
        row = {"Типы грузовых единиц": "1x40REHC"}
        context = {
            "container": "SEBU5092628", "container_iso": container_iso_from_ttn(row, "SEBU5092628"),
            "container_tare": container_tare_from_ttn(row, "SEBU5092628"), "container_provider": "1",
            "planned_departure_datetime": datetime(2026, 12, 7, 9), "weight": "1000", "cargo_name": "Груз",
            "client": party, "carrier": party, "consignee": party,
            "client_edo": "client-edo", "carrier_edo": "carrier-edo",
            "client_contract": {"number": "1", "date": "2026-01-01"},
            "carrier_contract": {"number": "2", "date": "2026-01-01"},
            "loading": "г. Москва", "delivery": "г. Санкт-Петербург",
            "order_date": "07.12.2026", "order_number": "216426",
        }
        for direction in ("client_to_taglex", "taglex_to_carrier"):
            for value in (context["container_iso"], "45R1", "40HC"):
                with self.subTest(direction=direction, value=value):
                    current = {**context, "container_iso": value}
                    root = ET.fromstring(Generator.forwarding_order_userdata(current, "Иванов Иван", direction))
                    container = root.find(".//TransportContainer")
                    self.assertEqual(container.get("ISOContainer"), "45R1" if value != "40HC" else "40HC")
                    self.assertEqual(container.get("ContainerTareWeight"), "3700")
                    self.assertEqual(container.findtext("IntContainerId"), "SEBU5092628")
        with self.assertRaisesRegex(ValueError, "ISO"):
            Generator.forwarding_order_userdata({**context, "container_iso": "40REHCUNKNOWN"}, "Иванов Иван")

    def test_reefer_high_cube_is_supported_in_all_parsers(self):
        for value in ("1x40REHC", "1х40REHC", "1x40rehc", "40 REHC"):
            with self.subTest(value=value):
                row = {"Типы грузовых единиц": value}
                self.assertEqual(container_iso_from_ttn(row, "SEBU5092628"), "40REHC")
                self.assertEqual(container_tare_from_ttn(row, "SEBU5092628"), "3700")
                self.assertEqual(transport_mode_from_ttn(row), "container")

    def test_mixed_container_sizes_remain_ambiguous(self):
        with self.assertRaises(ValueError):
            container_iso_from_ttn({"Типы грузовых единиц": "1x20GP, 1x40REHC"}, "SEBU5092628")

    def test_mixed_truck_and_container_remains_ambiguous(self):
        self.assertIsNone(transport_mode_from_ttn({"Типы грузовых единиц": "1x40REHC, 1xТент"}))

    def test_unknown_suffix_is_not_partially_recognized(self):
        row = {"Типы грузовых единиц": "1x40REHCUNKNOWN"}
        self.assertIsNone(transport_mode_from_ttn(row))
        with self.assertRaises(ValueError):
            container_iso_from_ttn(row, "SEBU5092628")


if __name__ == "__main__":
    unittest.main()
