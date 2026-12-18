import unittest

from app.settings import parse_port


class ParsePortTest(unittest.TestCase):
    def test_valid(self):
        self.assertEqual(parse_port("8080"), 8080)

    def test_out_of_range(self):
        with self.assertRaises(ValueError):
            parse_port("70000")


if __name__ == "__main__":
    unittest.main()
