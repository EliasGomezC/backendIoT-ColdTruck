const express = require('express');
const SensorReading = require('../models/SensorReading');
const Trip = require('../models/Trip');
const Alert = require('../models/Alert');
const axios = require("axios");
const Rute = require('../models/Rute')


const router = express.Router();

router.get('/', async (_req, res) => {
    try {
        const readings = await SensorReading.find();
        res.json(readings);
    } catch (error) {
        console.error('GET /sensor_readings', error);
        res.status(500).json({ error: 'Error getting sensor readings' });
    }
});

router.post('/', async (req, res) => {
    try {
        const {
            tempReadingValue,
            humReadingValue,
            IDSensor,
            IDTrip
        } = req.body;

        const reading = new SensorReading({
            tempReadingValue,
            humReadingValue,
            IDSensor,
            IDTrip,
            dateTime: new Date()
        });

        await reading.save();

        if (IDTrip) {
            const trip = await Trip.findById(Number(IDTrip));
            if (trip) {
                let alertType = null;
                if (typeof tempReadingValue === 'number' && tempReadingValue > 30) {
                    alertType = 'High Temperature';
                } else if (typeof tempReadingValue === 'number' && tempReadingValue < 0) {
                    alertType = 'Low Temperature';
                }
                if (alertType) {
                    const alert = await Alert.findOne({ type: alertType });
                    if (alert) {
                        trip.alerts.push({
                            IDAlert: alert._id,
                            dateTime: new Date(),
                            temperature: tempReadingValue,
                            humidity: humReadingValue
                        });
                        await trip.save();
                    }
                }
            }
        }

        res.status(201).json(reading);
    } catch (error) {
        console.error('POST /sensor_readings', error);
        res.status(400).json({ error: 'Error saving sensor reading' });
    }
});

// 1. Buscar IDBox de un Sensor
const getActiveBox = async (IDSensor) => {
    try {
        console.log("Consultando Box para el Sensor:", IDSensor);  // Agrega esta línea
        const response = await axios.get(`http://localhost:5000/api/sensor_box/sensor/${IDSensor}/active-box`);
        return response.data.IDBox; // Devuelve el IDBox
    } catch (error) {
        console.error("Error al obtener IDBox del sensor:", error);
        return null;
    }
};


// 2. Buscar IDTrip de un Box
const getIDTrip = async (IDBox) => {
    try {
        const response = await axios.get(`http://localhost:5000/api/sensor_box/trip/${IDBox}`);
        return response.data.IDTrip; // Devuelve el IDTrip
    } catch (error) {
        console.error("Error al obtener IDTrip del Box:", error);
        return null;
    }
};

let activeAlerts = {
    'Low Temperature': false,
    'High Temperature': false,
    'Low Humidity': false,
    'High Humidity': false,
};

// Función para obtener los rangos de temperatura y humedad de la ruta
const getRuteLimits = async (IDRute) => {
    try {
        const rute = await Rute.findById(IDRute);
        if (rute) {
            return {
                maxTemp: rute.maxTemp,
                minTemp: rute.minTemp,
                maxHum: rute.maxHum,
                minHum: rute.minHum
            };
        } else {
            throw new Error('No se encontró la ruta.');
        }
    } catch (error) {
        console.error('Error al obtener los rangos de la ruta:', error);
        return null;
    }
};

// Función para verificar y generar alertas
// Función para verificar y generar alertas
const checkAndGenerateAlert = async (tempReadingValue, humReadingValue, IDTrip) => {
  const trip = await Trip.findById(IDTrip);
  if (!trip) {
    console.error('No se encontró el viaje con ID:', IDTrip);
    return;
  }

  const ruteLimits = await getRuteLimits(trip.IDRute);
  if (!ruteLimits) {
    return; // Si no hay datos de la ruta, no generamos alertas
  }

  let alertType = null;
  let alertDescription = '';
  let alertData = {}; // Objeto para almacenar los datos de la alerta

  // Verificar temperatura
  if (tempReadingValue > ruteLimits.maxTemp && !activeAlerts['High Temperature']) {
    alertType = 'High Temperature';
    alertDescription = 'Temperature is higher than the allowed maximum range.';
    activeAlerts['High Temperature'] = true;  // Marcar alerta como activa
    alertData = { temperature: tempReadingValue }; // Solo temperatura
  } else if (tempReadingValue < ruteLimits.minTemp && !activeAlerts['Low Temperature']) {
    alertType = 'Low Temperature';
    alertDescription = 'Temperature is lower than the allowed minimum range.';
    activeAlerts['Low Temperature'] = true;  // Marcar alerta como activa
    alertData = { temperature: tempReadingValue }; // Solo temperatura
  }

  // Verificar humedad
  if (humReadingValue > ruteLimits.maxHum && !activeAlerts['High Humidity']) {
    alertType = 'High Humidity';
    alertDescription = 'Humidity is higher than the allowed maximum range.';
    activeAlerts['High Humidity'] = true;  // Marcar alerta como activa
    alertData = { humidity: humReadingValue }; // Solo humedad
  } else if (humReadingValue < ruteLimits.minHum && !activeAlerts['Low Humidity']) {
    alertType = 'Low Humidity';
    alertDescription = 'Humidity is lower than the allowed minimum range.';
    activeAlerts['Low Humidity'] = true;  // Marcar alerta como activa
    alertData = { humidity: humReadingValue }; // Solo humedad
  }

  // Si se detectó alguna alerta
  if (alertType) {
    // Buscar la alerta en la colección Alert
    const alert = await Alert.findOne({ type: alertType });
    if (alert) {
      // Crear la alerta en el viaje
      trip.alerts.push({
        IDAlert: alert._id,
        dateTime: new Date(),
        temperature: alertData.temperature,  // Solo se inserta la temperatura si es relevante
        humidity: alertData.humidity,        // Solo se inserta la humedad si es relevante
        description: alertDescription
      });

      // Guardar el viaje con la nueva alerta
      await trip.save();
      console.log(`Alerta generada para el viaje ${IDTrip}: ${alertType}`);
    }
  }

  // Si los valores vuelven a la normalidad, desactivar la alerta correspondiente
  if (tempReadingValue >= ruteLimits.minTemp && tempReadingValue <= ruteLimits.maxTemp) {
    activeAlerts['Low Temperature'] = false;
    activeAlerts['High Temperature'] = false;
  }

  if (humReadingValue >= ruteLimits.minHum && humReadingValue <= ruteLimits.maxHum) {
    activeAlerts['Low Humidity'] = false;
    activeAlerts['High Humidity'] = false;
  }
};


// Ruta para insertar la lectura de un sensor y verificar alertas
router.post("/insert", async (req, res) => {
    try {
        const { IDSensor, tempReadingValue, humReadingValue } = req.body;

        if (!IDSensor || !tempReadingValue || !humReadingValue) {
            return res.status(400).json({ error: "Se requieren IDSensor, tempReadingValue y humReadingValue." });
        }

        // Obtener el IDBox del sensor
        const IDBox = await getActiveBox(IDSensor);
        if (!IDBox) {
            return res.status(404).json({ error: "No se encontró un Box activo para este sensor." });
        }

        // Obtener el IDTrip del Box
        const IDTrip = await getIDTrip(IDBox);
        if (!IDTrip) {
            return res.status(404).json({ error: "No se encontró un Trip asociado al Box." });
        }

        // Verificar y generar alertas si es necesario
        await checkAndGenerateAlert(tempReadingValue, humReadingValue, IDTrip);

        // Crear la lectura del sensor
        const newReading = new SensorReading({
            tempReadingValue,
            humReadingValue,
            IDSensor,
            IDTrip,
            dateTime: new Date(),
        });

        // Guardar la lectura del sensor
        await newReading.save();

        // Respuesta con la nueva lectura
        res.status(201).json(newReading);
    } catch (error) {
        console.error("Error al guardar la lectura del sensor:", error);
        res.status(500).json({ error: "Error al guardar la lectura del sensor." });
    }
});


module.exports = router;