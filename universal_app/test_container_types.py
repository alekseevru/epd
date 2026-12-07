import unittest

from container_types import container_iso_from_ttn, container_tare_from_ttn, transport_mode_from_ttn


class ContainerTypesTests(unittest.TestCase):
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
