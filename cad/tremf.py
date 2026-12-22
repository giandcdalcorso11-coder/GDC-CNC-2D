# -*- coding: utf-8 -*-
"""Leggere una mesh da un file .model di un 3MF (punti e triangoli)."""
import re
import numpy as np


def leggi(path):
    s = open(path, encoding='utf-8', errors='replace').read()
    V = np.array(re.findall(
        r'<vertex x="([-\d.eE]+)" y="([-\d.eE]+)" z="([-\d.eE]+)"', s), float)
    T = np.array(re.findall(
        r'<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"', s), int)
    return V, T
